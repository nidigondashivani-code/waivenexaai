import { describe, expect, it } from "vitest";
import { createUserSchema, inviteSchema } from "@/features/organization/users/models/schemas";

const employee = {
  email: "employee@example.com",
  firstName: "Sam",
  lastName: "Lee",
  role: "MEMBER",
  jobTitle: "Sales",
  phone: "",
  teamIds: [],
  customRoleIds: [],
  setPassword: false,
  password: "",
};

describe("organization employee creation", () => {
  it("accepts the drawer's unassigned department without granting another role", () => {
    expect(createUserSchema.parse({ ...employee, departmentId: null })).toMatchObject({
      departmentId: null,
      role: "MEMBER",
    });
  });

  it("keeps an explicitly chosen department", () => {
    const departmentId = "00000000-0000-4000-8000-000000000001";
    expect(createUserSchema.parse({ ...employee, departmentId }).departmentId).toBe(departmentId);
  });

  it("still validates an initial password when enabled", () => {
    expect(createUserSchema.safeParse({ ...employee, departmentId: null, setPassword: true }).success).toBe(false);
  });

  it("retains the employee invitation requirement", () => {
    expect(inviteSchema.safeParse({ email: employee.email, role: "MEMBER", departmentId: null }).success).toBe(false);
  });
});
