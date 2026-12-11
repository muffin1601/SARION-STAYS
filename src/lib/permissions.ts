// Compatibility exports. New relational code should import from auth/access.
export { requireAccess } from "@/lib/auth/access";
export { roleHasPermission } from "@/lib/auth/access-policy";
export type { AccessContext } from "@/lib/auth/access";
export type { Permission } from "@/lib/auth/access-policy";
