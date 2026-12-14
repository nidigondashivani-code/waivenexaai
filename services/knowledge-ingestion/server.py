"""Bounded extraction and public website ingestion for the Knowledge Platform."""

import collections
import hmac
import http.client
import io
import ipaddress
import json
import os
import re
import socket
import ssl
import subprocess
import threading
import time
import urllib.parse
import urllib.robotparser
import warnings
import xml.etree.ElementTree as ET
import zipfile
from email import policy
from email.parser import BytesParser
from html.parser import HTMLParser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

MAX_UPLOAD = 20 * 1024 * 1024
MAX_PAGE = 2 * 1024 * 1024
MAX_TEXT = 500_000
AGENT = "WaiveNexaKnowledgeBot"
URL_TOKEN = os.getenv("KNOWLEDGE_INGESTION_TOKEN", "")
TLS = ssl.create_default_context()
SLOTS = threading.BoundedSemaphore(4)


class PageParser(HTMLParser):
    ignored = {"script", "style", "template", "noscript"}
    blocks = {"title", "p", "br", "li", "div", "section", "tr", "h1", "h2", "h3", "h4"}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.hidden = []
        self.parts = []
        self.title = ""
        self.language = ""
        self.links = []
        self.in_title = False

    def handle_starttag(self, tag, attrs):
        options = dict(attrs)
        if tag in self.ignored:
            self.hidden.append(tag)
        if self.hidden:
            return
        if tag in self.blocks:
            self.parts.append("\n")
        if tag == "title":
            self.in_title = True
        if tag == "html" and options.get("lang"):
            self.language = options["lang"][:40]
        if tag == "a" and options.get("href") and len(self.links) < 500:
            self.links.append(options["href"])

    def handle_endtag(self, tag):
        if self.hidden:
            if tag == self.hidden[-1]:
                self.hidden.pop()
            return
        if tag == "title":
            self.in_title = False
        if tag in self.blocks:
            self.parts.append("\n")

    def handle_data(self, data):
        if not self.hidden:
            self.parts.append(data)
            if self.in_title:
                self.title += data

    def text(self):
        return format_text("".join(self.parts))


def format_text(value):
    lines = (" ".join(line.split()) for line in value.splitlines())
    return "\n".join(line for line in lines if line)[:MAX_TEXT]


def detect_text_language(value):
    from langdetect import DetectorFactory, LangDetectException, detect

    DetectorFactory.seed = 0
    try:
        return detect(value[:4000]) if len(value) >= 40 else ""
    except LangDetectException:
        return ""


def document_xml(data):
    if b"\x00" in data or re.search(br"<!\s*(DOCTYPE|ENTITY)", data, re.I):
        raise ValueError("Unsupported XML document.")
    return ET.fromstring(data)


def extract_file(name, data, ocr, detect_language):
    extension = Path(name).suffix.lower()
    language = ""
    if extension in {".html", ".htm"}:
        parser = PageParser()
        parser.feed(data.decode("utf-8-sig", errors="replace"))
        text, language = parser.text(), parser.language
    elif extension == ".docx":
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            entry = archive.getinfo("word/document.xml")
            if entry.file_size > 8 * 1024 * 1024:
                raise ValueError("DOCX content exceeds the extraction limit.")
            root = document_xml(archive.read(entry))
        ns = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
        text = "\n".join("".join(node.text or "" for node in p.iter(f"{ns}t")) for p in root.iter(f"{ns}p"))
    elif extension == ".pdf":
        from pypdf import PdfReader

        reader = PdfReader(io.BytesIO(data))
        if reader.is_encrypted or len(reader.pages) > 300:
            raise ValueError("Extractable PDFs must be unencrypted and at most 300 pages.")
        output, length = [], 0
        for page in reader.pages:
            content = page.extract_text() or ""
            output.append(content[:MAX_TEXT - length])
            length += len(content)
            if length >= MAX_TEXT:
                break
        text = "\n".join(output)
    elif extension in {".txt", ".csv", ".md", ".markdown", ".vtt", ".srt"}:
        text = data.decode("utf-8-sig", errors="replace")[:MAX_TEXT]
    elif extension in {".png", ".jpg", ".jpeg", ".webp", ".tiff", ".tif", ".bmp"} and ocr:
        from PIL import Image

        Image.MAX_IMAGE_PIXELS = 24_000_000
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(io.BytesIO(data)) as image:
                if getattr(image, "n_frames", 1) != 1:
                    raise ValueError("OCR supports single-frame images.")
                bitmap = io.BytesIO()
                image.convert("RGB").save(bitmap, format="PNG")
        process = subprocess.run(["tesseract", "stdin", "stdout", "-l", "eng"], input=bitmap.getvalue(),
                                 capture_output=True, check=True, timeout=15)
        text = process.stdout.decode("utf-8", errors="replace")
    else:
        raise ValueError("Unsupported extraction format.")
    if not text.strip():
        raise ValueError("No extractable text was found.")
    text = text[:MAX_TEXT]
    if detect_language and not language:
        language = detect_text_language(text)
    return {"text": text, **({"language": language} if language and detect_language else {})}


def site_url(value, host=None):
    if not isinstance(value, str) or len(value) > 2048 or re.search(r"[\x00-\x20\x7f\\]", value):
        raise ValueError("Invalid website URL.")
    parsed = urllib.parse.urlsplit(value)
    if parsed.scheme not in {"https", "http"} or parsed.username or parsed.password or not parsed.hostname:
        raise ValueError("Invalid website URL.")
    expected = 443 if parsed.scheme == "https" else 80
    if parsed.port not in {None, expected}:
        raise ValueError("Unsupported website port.")
    if host is not None and parsed.hostname != host:
        raise ValueError("Cross-host URLs are outside this crawl.")
    return parsed._replace(fragment="")


def public_addresses(host, port):
    addresses = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
    ips = list(dict.fromkeys(row[4][0] for row in addresses))
    for value in ips:
        ip = ipaddress.ip_address(value)
        if not ip.is_global or ip.is_multicast or ip.is_reserved or getattr(ip, "ipv4_mapped", None):
            raise ValueError("The crawler can only access public websites.")
    return ips


def fetch_page(value, host, deadline, allowed=None):
    for _ in range(4):
        parsed = site_url(value, host)
        if allowed and not allowed(parsed.geturl()):
            raise ValueError("The website disallows access to this page.")
        https = parsed.scheme == "https"
        port = 443 if https else 80
        timeout = min(4, deadline - time.monotonic())
        if timeout <= 0:
            raise TimeoutError("Website import timed out.")
        addresses = public_addresses(host, port)
        # Keep the original hostname for TLS verification and the HTTP Host header.
        connection = (http.client.HTTPSConnection(host, port, context=TLS, timeout=timeout)
                      if https else http.client.HTTPConnection(host, port, timeout=timeout))
        connection._create_connection = lambda address, timeout, source: socket.create_connection((addresses[0], port), timeout, source)
        try:
            path = urllib.parse.urlunsplit(("", "", parsed.path or "/", parsed.query, ""))
            connection.request("GET", path, headers={"User-Agent": AGENT, "Accept-Encoding": "identity"})
            response = connection.getresponse()
            if response.status in {301, 302, 303, 307, 308}:
                destination = response.getheader("Location")
                if not destination:
                    raise ValueError("Invalid website redirect.")
                value = urllib.parse.urljoin(value, destination)
                continue
            if response.status != 200:
                raise ValueError(f"Website returned HTTP {response.status}.")
            if response.getheader("Content-Encoding", "identity").lower() != "identity":
                raise ValueError("Unsupported website content encoding.")
            data = bytearray()
            while True:
                if time.monotonic() >= deadline:
                    raise TimeoutError("Website import timed out.")
                chunk = response.read1(65_536)
                if not chunk:
                    break
                data.extend(chunk)
                if len(data) > MAX_PAGE:
                    raise ValueError("Website response exceeds the import limit.")
            return parsed.geturl(), bytes(data), response.headers.get_content_type(), response.headers.get_content_charset()
        finally:
            connection.close()
    raise ValueError("Too many website redirects.")


def crawl(value, mode, max_pages, detect=True):
    start = site_url(value)
    host = start.hostname
    root = f"{start.scheme}://{start.netloc}"
    deadline = time.monotonic() + 24
    robots = urllib.robotparser.RobotFileParser()
    try:
        _, rules, _, _ = fetch_page(f"{root}/robots.txt", host, deadline)
        robots.parse(rules.decode("utf-8", errors="replace").splitlines())
    except ValueError as error:
        if str(error) not in {"Website returned HTTP 404.", "Website returned HTTP 410."}:
            raise
        robots.parse([])
    if mode not in {"single", "sitemap", "domain"}:
        raise ValueError("Unsupported website import mode.")
    queue = collections.deque([(start.geturl(), mode == "sitemap")])
    visited = set()
    pages = []
    while queue and len(visited) < max_pages * 3 and len(pages) < max_pages and time.monotonic() < deadline:
        value, sitemap = queue.popleft()
        try:
            candidate = site_url(value, host).geturl()
            if candidate in visited or not robots.can_fetch(AGENT, candidate):
                continue
            visited.add(candidate)
            final, data, media, charset = fetch_page(candidate, host, deadline, lambda target: robots.can_fetch(AGENT, target))
            if not robots.can_fetch(AGENT, final):
                continue
            if sitemap:
                xml = document_xml(data)
                for loc in list(xml.findall("./{*}*/{*}loc"))[:max_pages * 3]:
                    if loc.text:
                        queue.append((urllib.parse.urljoin(final, loc.text.strip()), xml.tag.endswith("sitemapindex")))
                continue
            if media not in {"text/html", "application/xhtml+xml", "text/plain"}:
                continue
            decoded = data.decode(charset or "utf-8", errors="replace")
            parser = PageParser()
            if media != "text/plain":
                parser.feed(decoded)
            text = format_text(decoded) if media == "text/plain" else parser.text()
            if text:
                language = parser.language or (detect_text_language(text) if detect else "")
                pages.append({"url": final, "title": format_text(parser.title)[:240] or final[:240], "text": text,
                              **({"language": language} if language else {})})
            if mode == "domain":
                for link in parser.links[:max_pages * 3]:
                    if len(queue) < max_pages * 6:
                        queue.append((urllib.parse.urljoin(final, link), False))
        except (ValueError, LookupError, OSError, ET.ParseError, http.client.HTTPException):
            if mode == "single":
                raise
    if not pages:
        raise ValueError("No permitted text pages were found.")
    return {"pages": pages}


def extract_multipart(content_type, body):
    headers = ("Content-Type: " + content_type + "\r\nMIME-Version: 1.0\r\n\r\n").encode("ascii")
    message = BytesParser(policy=policy.default).parsebytes(headers + body)
    if not message.is_multipart():
        raise ValueError("Expected a multipart upload.")
    parts = {part.get_param("name", header="content-disposition"): part for part in message.iter_parts()}
    file = parts.get("file")
    if file is None or not file.get_filename():
        raise ValueError("Choose a file to extract.")
    file_data = file.get_payload(decode=True)
    if not file_data or len(file_data) > MAX_UPLOAD:
        raise ValueError("File exceeds the extraction limit or is empty.")
    flags = {name: name in parts and parts[name].get_payload(decode=True) == b"true" for name in ("ocr", "detectLanguage")}
    return extract_file(file.get_filename(), file_data, flags["ocr"], flags["detectLanguage"])


class Handler(BaseHTTPRequestHandler):
    def setup(self):
        super().setup()
        self.connection.settimeout(10)

    def respond(self, status, payload):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        if URL_TOKEN and not hmac.compare_digest(self.headers.get("Authorization", "").encode(), f"Bearer {URL_TOKEN}".encode()):
            self.respond(401, {"error": "Unauthorized"})
            return
        if self.path not in {"/extract", "/crawl"}:
            self.respond(404, {"error": "Unknown ingestion operation"})
            return
        if not SLOTS.acquire(blocking=False):
            self.respond(503, {"error": "Ingestion capacity reached"})
            return
        try:
            maximum = MAX_UPLOAD + 65_536 if self.path == "/extract" else 8192
            size = int(self.headers.get("Content-Length", "-1"))
            if not 0 < size <= maximum:
                self.respond(413, {"error": "Invalid ingestion request size"})
                return
            body = self.rfile.read(size)
            if self.path == "/extract":
                result = extract_multipart(self.headers.get("Content-Type", ""), body)
            else:
                definition = json.loads(body)
                mode = definition["mode"]
                limit = 1 if mode == "single" else max(1, min(25, int(definition["maxPages"])))
                result = crawl(definition["url"], mode, limit, definition.get("detectLanguage", True) is True)
            self.respond(200, result)
        except (ValueError, KeyError, TypeError, LookupError, OSError, ET.ParseError, http.client.HTTPException, zipfile.BadZipFile, subprocess.SubprocessError):
            self.respond(422, {"error": "Unable to extract text from the requested source"})
        except Exception:
            self.respond(500, {"error": "Ingestion failed"})
        finally:
            SLOTS.release()


if __name__ == "__main__":
    with ThreadingHTTPServer((os.getenv("INGESTION_BIND", "127.0.0.1"), 4101), Handler) as server:
        server.serve_forever()
