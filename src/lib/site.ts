export type NavItem =
  | { readonly kind: "page"; readonly label: string; readonly href: string }
  | { readonly kind: "feed"; readonly label: string; readonly href: string };

export interface ProjectItem {
  readonly name: string;
  readonly href: string;
  readonly stack: readonly [string, ...string[]];
  readonly description: string;
}

export const SITE = {
  name: "trappi.dev",
  title: "trappi.dev — Daniele Trapani",
  description:
    "Engineering notes by Daniele Trapani on TypeScript, Effect, React, Rust, and AI systems.",
  url: "https://trappi.dev",
  locale: "en_US",
  ogImage: "/og.png",
  ogImageAlt: "trappi.dev — Engineering notes by Daniele Trapani",
  author: {
    name: "Daniele Trapani",
    alias: "trappi",
    role: "Staff Software Engineer & Frontend Tech Lead",
    handle: "@danitrap",
    githubUrl: "https://github.com/danitrap",
    xUrl: "https://x.com/danitrap",
  },
} as const;

export const NAV_ITEMS = [
  { kind: "page", label: "Writing", href: "/" },
  { kind: "page", label: "Projects", href: "/projects/" },
  { kind: "page", label: "About", href: "/about/" },
  { kind: "feed", label: "RSS", href: "/rss.xml" },
] as const satisfies readonly NavItem[];

export const PROJECTS = [
  {
    name: "satispay-ynab-import",
    href: "https://github.com/danitrap/satispay-ynab-import",
    stack: ["TypeScript", "Effect", "Cloudflare Workers"],
    description:
      "Self-hosted HTTP API to preview and import Satispay exports into YNAB.",
  },
  {
    name: "hn500-rs",
    href: "https://github.com/danitrap/hn500-rs",
    stack: ["Rust"],
    description: "Hacker News 500 Telegram bot.",
  },
  {
    name: "fakescanner",
    href: "https://github.com/danitrap/fakescanner",
    stack: ["Shell"],
    description: "Convert a PDF into a realistic phone-scanned PDF.",
  },
  {
    name: "version-lens.nvim",
    href: "https://github.com/danitrap/version-lens.nvim",
    stack: ["Lua", "Neovim"],
    description:
      "Neovim plugin showing installed package versions inline in package.json.",
  },
  {
    name: "cheatsh.nvim",
    href: "https://github.com/danitrap/cheatsh.nvim",
    stack: ["Lua", "Neovim"],
    description:
      "Neovim plugin for quick access to cheat.sh cheatsheets directly inside the editor.",
  },
] as const satisfies readonly ProjectItem[];
