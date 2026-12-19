import { plainToInstance } from 'class-transformer';
import { validate, type ValidationError } from 'class-validator';
import type { RequestHandler } from 'express';
import { validationResult } from 'express-validator';
import { currentUser } from '#app/helpers/request.js';
import { BadRequestException, ValidationException } from '#app/utils/http-exceptions.js';
import type { FieldRule } from '#app/validators/common/rules.js';

type Dto = new () => object;

/** Versions 1-8, or the nil and max UUIDs. */
const UUID =
  /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}|0{8}-0{4}-0{4}-0{4}-0{12}|f{8}-f{4}-f{4}-f{4}-f{12})$/i;

/** Rejects the request unless every named path parameter is a UUID. */
export const uuidParams =
  (...names: string[]): RequestHandler =>
  (req, _res, next) => {
    for (const name of names) {
      const value = req.params[name];
      if (typeof value !== 'string' || !UUID.test(value)) throw new BadRequestException('Validation failed (uuid is expected)');
    }
    next();
  };

/** For routes that act on behalf of a person: refuses organization API keys before anything is parsed. */
export const requireUser: RequestHandler = (req, _res, next) => {
  currentUser(req);
  next();
};

/** Replaces `req.body` with a validated instance of the DTO. Unknown properties are refused. */
export const validateBody =
  (dto: Dto): RequestHandler =>
  async (req, _res, next) => {
    req.body = await toValidated(dto, req.body);
    next();
  };

/** Checks `req.body` with express-validator rules (validators/). Unknown properties are refused. */
export const validateFields = (rules: FieldRule[]): RequestHandler => {
  const known = new Set(rules.map((r) => r.field));
  return async (req, _res, next) => {
    req.body ??= {};
    assertObject(req.body);
    const unknown = Object.keys(req.body as object).filter((key) => !known.has(key));
    for (const { chain } of rules) await chain.run(req);
    const failed = validationResult(req).array().flatMap((e) => (e.type === 'field' ? [{ field: e.path, message: String(e.msg) }] : []));
    const errors = [...unknown.map((field) => ({ field, message: `property ${field} should not exist` })), ...failed];
    if (errors.length) throw new ValidationException(errors);
    next();
  };
};

/** Puts a validated instance of the DTO on `req.validatedQuery`. */
export const validateQuery =
  (dto: Dto): RequestHandler =>
  async (req, _res, next) => {
    req.validatedQuery = await toValidated(dto, req.query);
    next();
  };

async function toValidated(dto: Dto, value: unknown): Promise<object> {
  const plain = value ?? {};
  assertObject(plain);
  const instance = plainToInstance(dto, plain);
  const errors = await validate(instance, {
    whitelist: true,
    forbidNonWhitelisted: true,
    forbidUnknownValues: false,
    validationError: { target: false },
  });
  if (errors.length) throw new BadRequestException(messages(errors));
  return instance;
}

/** Refuses lists and plain values, and removes keys that could change a prototype. */
function assertObject(value: unknown): asserts value is object {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new BadRequestException(['Validation failed (object is expected)']);
  stripPrototypeKeys(value);
}

/** Every message, nested ones prefixed with the path of their parent ("address.city must be a string"). */
function messages(errors: ValidationError[], parent = ''): string[] {
  return errors.flatMap((e) => [
    ...Object.values(e.constraints ?? {}).map((m) => (parent ? `${parent}.${m}` : m)),
    ...messages(e.children ?? [], parent ? `${parent}.${e.property}` : e.property),
  ]);
}

/** Removes `__proto__` and `constructor.prototype` keys, so copying the value cannot change a prototype. */
function stripPrototypeKeys(value: object): void {
  const pending: object[] = [value];
  for (let current = pending.pop(); current; current = pending.pop()) {
    const record = current as Record<string, unknown>;
    if (Object.hasOwn(record, '__proto__')) delete record['__proto__'];
    const own = Object.hasOwn(record, 'constructor') ? record['constructor'] : null;
    if (own && typeof own === 'object') delete (own as Record<string, unknown>)['prototype'];
    for (const child of Object.values(record)) if (child && typeof child === 'object') pending.push(child);
  }
}
