import { describe, expect, it, vi } from "vitest";

vi.mock("@sdkwork/manager-pc-admin-core", () => ({
  getManagerMembershipBackendService: () => ({}),
}));

import { createSdkworkManagerMembershipAdminContribution } from "../src";

describe("membership admin contribution", () => {
  it("registers commercial membership routes and hides detail navigation", () => {
    const contribution = createSdkworkManagerMembershipAdminContribution("en-US");
    expect(contribution.defaultPath).toBe("/admin/memberships/overview");
    expect(contribution.routes.map((route) => route.path)).toEqual([
      "/admin/memberships/overview",
      "/admin/memberships/members",
      "/admin/memberships/members/:id",
      "/admin/memberships/plans",
      "/admin/memberships/package-groups",
      "/admin/memberships/packages",
      "/admin/memberships/programs",
      "/admin/memberships/entitlements",
    ]);
    expect(contribution.routes[2]?.navigationVisible).toBe(false);
    expect(contribution.routes.every((route) => route.requiredPermissions?.includes("commerce.memberships.read"))).toBe(true);
    expect(contribution.routes.filter((route) => route.navigationVisible !== false).map((route) => route.navigationGroups?.[0]?.id)).toEqual([
      "member-operations",
      "member-operations",
      "membership-catalog",
      "membership-catalog",
      "membership-catalog",
      "membership-catalog",
      "entitlements",
    ]);
  });

  it("resolves Chinese module copy", () => {
    expect(createSdkworkManagerMembershipAdminContribution("zh-CN").displayName).toBe("会员中心");
  });

  it("registers the membership programs page in the catalog navigation", () => {
    const contribution = createSdkworkManagerMembershipAdminContribution("zh-CN");
    const programs = contribution.routes.find(
      (route) => route.path === "/admin/memberships/programs",
    );
    expect(programs?.id).toBe("commerce.memberships.programs");
    expect(programs?.label).toBe("会员项目");
    expect(programs?.navigationGroups?.[0]?.id).toBe("membership-catalog");
  });
});
