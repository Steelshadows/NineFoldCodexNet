import type { Role } from "./auth";

export interface FeatureModule {
  key: string;
  title: string;
  description: string;
  role?: Role;
  render: () => string;
}

export const modules: readonly FeatureModule[] = [
  {
    key: "hello-world",
    title: "Hello World",
    description: "Open a simple greeting, the first app on NineFold.",
    render: () => `<section class="panel greeting"><h1>Hello, world!</h1></section>`,
  },
];

export function modulePath(module: FeatureModule) {
  return `/modules/${module.key}`;
}

export function appStorePath(module: FeatureModule) {
  return `/app-store/${module.key}`;
}

export function modulesForRole(role: Role) {
  return modules.filter((module) => !module.role || module.role === role);
}
