import { z } from "zod";
import { email, optionalText, phoneE164, uuidOrNull } from "@/shared/models/schemas/common";

export const SYSTEM_ROLE_VALUES = ["OWNER", "MEMBER"] as const;
export const systemRole = z.enum(SYSTEM_ROLE_VALUES);

const personName = (label: string) => z.string().trim().min(1, `Enter a ${label}`).max(60, "Use 60 characters or fewer");
const optionalPersonName = z
  .string()
  .trim()
  .max(60, "Use 60 characters or fewer")
  .transform((v) => (v === "" ? undefined : v))
  .optional();

const placement = {
  jobTitle: optionalText(100),
  departmentId: uuidOrNull,
  teamIds: z.array(z.string().min(1)).max(50).optional(),
  customRoleIds: z.array(z.string().min(1)).max(50).optional(),
};

/** Everyone except an owner works in a department: it decides which agents, voices and knowledge they can use. */
const needsDepartment = (v: { role: string; departmentId?: string | null }, ctx: z.RefinementCtx) => {
  if (v.role !== "OWNER" && !v.departmentId) ctx.addIssue({ code: "custom", path: ["departmentId"], message: "Choose the department they will work in" });
};

export const inviteSchema = z.object({
  email,
  role: systemRole,
  firstName: optionalPersonName,
  lastName: optionalPersonName,
  message: z
    .string()
    .trim()
    .max(500, "Use 500 characters or fewer")
    .transform((v) => (v === "" ? undefined : v))
    .optional(),
  ...placement,
}).superRefine(needsDepartment);
export type InviteInput = z.input<typeof inviteSchema>;
export type InviteValues = z.output<typeof inviteSchema>;

/** Mirrors the API password policy so mistakes show before submitting. */
export const strongPassword = z
  .string()
  .min(10, "Use at least 10 characters")
  .max(128, "Use 128 characters or fewer")
  .regex(/[a-z]/, "Add a lowercase letter")
  .regex(/[A-Z]/, "Add an uppercase letter")
  .regex(/\d/, "Add a number")
  .regex(/[^A-Za-z0-9]/, "Add a symbol");

export const createUserSchema = z.object({
  email,
  firstName: personName("first name"),
  lastName: personName("last name"),
  phone: phoneE164,
  role: systemRole,
  setPassword: z.boolean().optional(),
  password: z.string().optional(),
  ...placement,
}).superRefine((v, ctx) => {
  needsDepartment(v, ctx);
  if (!v.setPassword) return;
  const res = strongPassword.safeParse(v.password ?? "");
  if (!res.success) ctx.addIssue({ code: "custom", path: ["password"], message: res.error.issues[0]?.message ?? "Choose a stronger password" });
});
export type CreateUserInput = z.input<typeof createUserSchema>;
export type CreateUserValues = z.output<typeof createUserSchema>;

export const editUserSchema = z.object({
  firstName: personName("first name"),
  lastName: optionalPersonName,
  phone: phoneE164,
  jobTitle: optionalText(100),
  departmentId: uuidOrNull,
});
export type EditUserInput = z.input<typeof editUserSchema>;
export type EditUserValues = z.output<typeof editUserSchema>;
