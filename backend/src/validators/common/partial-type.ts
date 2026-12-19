import { getMetadataStorage, IsOptional } from 'class-validator';

type Constructor<T> = new () => T;

/** The same rules as `Base` with every field optional, for update DTOs. */
export function PartialType<T extends object>(Base: Constructor<T>): Constructor<Partial<T>> {
  class Partially extends (Base as Constructor<object>) {}
  const fields = new Set(getMetadataStorage().getTargetValidationMetadatas(Base, '', true, false).map((m) => m.propertyName));
  for (const field of fields) IsOptional()(Partially.prototype, field);
  return Partially as Constructor<Partial<T>>;
}
