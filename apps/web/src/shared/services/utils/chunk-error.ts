/** True when a code-split file failed to download: the connection dropped, or a deploy replaced the file. */
export function isChunkLoadError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return error.name === "ChunkLoadError" || /loading (css )?chunk|dynamically imported module|importing a module script failed/i.test(error.message);
}
