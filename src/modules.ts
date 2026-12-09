import type { Role } from "./auth";

interface FeatureModule {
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
    description: "Open the first NineFold module.",
    render: () => `<section class="panel greeting"><h1>Hello, world!</h1></section>`,
  },
];

export function modulePath(module: FeatureModule) {
  return `/modules/${module.key}`;
}

export function visibleModules(role: Role) {
  return modules.filter((module) => !module.role || module.role === role);
}
