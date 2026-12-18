import { Param, ParseUUIDPipe } from '@nestjs/common';

/** `:organizationId` route param, validated as a UUID. Every organization-scoped route uses it. */
export const OrgId = () => Param('organizationId', new ParseUUIDPipe());

/** Any other `:<name>` UUID param. */
export const UuidParam = (name: string) => Param(name, new ParseUUIDPipe());
