export interface OrganizationLogo {
  id: string;
  name: string;
  logoPath: string;
  websiteUrl?: string;
}

/**
 * Sample placeholder organizations for the landing-page logo carousel.
 * Replace these entries (and the SVG files under /images/organizations/) with
 * verified client organizations when ready. These are NOT included in the live
 * organization counter served by /api/v1/public/platform.
 */
export const SAMPLE_ORGANIZATIONS: readonly OrganizationLogo[] = [
  { id: "nexora-technologies", name: "Nexora Technologies", logoPath: "/images/organizations/nexora-technologies.svg" },
  { id: "bluepeak-solutions", name: "BluePeak Solutions", logoPath: "/images/organizations/bluepeak-solutions.svg" },
  { id: "vertex-systems", name: "Vertex Systems", logoPath: "/images/organizations/vertex-systems.svg" },
  { id: "cloudnova", name: "CloudNova", logoPath: "/images/organizations/cloudnova.svg" },
  { id: "integra-digital", name: "Integra Digital", logoPath: "/images/organizations/integra-digital.svg" },
  { id: "elevate-healthcare", name: "Elevate Healthcare", logoPath: "/images/organizations/elevate-healthcare.svg" },
  { id: "orbit-enterprises", name: "Orbit Enterprises", logoPath: "/images/organizations/orbit-enterprises.svg" },
  { id: "primecore-solutions", name: "PrimeCore Solutions", logoPath: "/images/organizations/primecore-solutions.svg" },
  { id: "apex-innovations", name: "Apex Innovations", logoPath: "/images/organizations/apex-innovations.svg" },
  { id: "novabridge", name: "NovaBridge", logoPath: "/images/organizations/novabridge.svg" },
];
