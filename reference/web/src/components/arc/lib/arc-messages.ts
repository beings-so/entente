/**
 * Every word Arc components show or announce on their own, with English defaults. An app translates them once by
 * passing `messages` (and `locale`, for dates and numbers) to ArcProvider; props a component takes, such as a label,
 * still win over these. Words with a count or a name are functions, so an app can apply its own grammar.
 */
import type { ChatThreadLabels } from "../chat-thread/chat-thread";
import type { PasswordFieldMessages } from "../password-field/password-field";
import type { ThemePreference, UserStatus } from "../user-menu/user-menu";

export interface ArcMessages {
  copyButton: { copy: string; copied: string; failed: string };
  dialog: { close: string };
  select: { placeholder: string };
  holdToConfirm: { done: string; hint: (seconds: string) => string };
  skeleton: { loading: string };
  searchField: { clear: string };
  /** `label` is the main action's, as in "New organization". */
  splitButton: { more: (label: string) => string };
  filterToolbar: {
    /** The toolbar's accessible name. */
    label: string;
    addFilter: string;
    backToFields: string;
    empty: string;
    clearAll: string;
    /** `filter` is "Field: value", or the field alone. */
    remove: (filter: string) => string;
    added: (filter: string) => string;
    removed: (filter: string) => string;
    changed: (field: string, value: string) => string;
    /** A field's value once it has none. */
    any: string;
    allCleared: string;
  };
  tabs: { scrollLeft: string; scrollRight: string };
  passwordField: PasswordFieldMessages;
  table: {
    caption: string;
    empty: string;
    itemName: { one: string; other: string };
    selected: string;
    ascending: string;
    descending: string;
    sortedBy: (column: string, direction: string) => string;
    sortBy: (column: string, current: string | null) => string;
    someSelected: (count: number, total: number) => string;
    selectionCleared: string;
    selectAll: string;
    selectRow: (name: string) => string;
    clearSelection: string;
  };
  json: {
    label: string;
    search: string;
    searchPlaceholder: string;
    previousMatch: string;
    nextMatch: string;
    expandAll: string;
    collapseAll: string;
    copyValue: string;
    copyPath: string;
    copied: string;
    copyFailed: string;
    copiedPath: (path: string) => string;
    copiedValue: (path: string) => string;
    items: (count: number) => string;
    keys: (count: number) => string;
    showMore: (count: number) => string;
    hidden: (count: number) => string;
  };
  userMenu: {
    signOut: string;
    signingOut: string;
    accountMenu: (name: string, status: string | null) => string;
    status: string;
    theme: string;
    statuses: Record<UserStatus, string>;
    themes: Record<ThemePreference, string>;
  };
  chat: Omit<Required<ChatThreadLabels>, "today" | "yesterday"> & { placeholder: string; label: string };
  sidebarRail: {
    expand: string;
    collapse: string;
    expanded: string;
    collapsed: string;
    openNavigation: string;
    closeNavigation: string;
    navigation: string;
    breadcrumb: string;
    /** What a row's count counts when the row does not say: "4 new". */
    newItems: string;
  };
}

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
const firstName = (name: string) => name.split(" ")[0];

export const defaultArcMessages: ArcMessages = {
  copyButton: { copy: "Copy", copied: "Copied", failed: "Failed" },
  dialog: { close: "Close dialog" },
  select: { placeholder: "Select an option" },
  holdToConfirm: { done: "Done", hint: seconds => `Press and hold for ${seconds} seconds to confirm. With a keyboard, hold Space or Enter.` },
  skeleton: { loading: "Loading content" },
  searchField: { clear: "Clear search" },
  splitButton: { more: label => `${label} more actions` },
  filterToolbar: {
    label: "Active filters",
    addFilter: "Add filter",
    backToFields: "Back to fields",
    empty: "No filters applied",
    clearAll: "Clear all",
    remove: filter => `Remove ${filter}`,
    added: filter => `Added ${filter}`,
    removed: filter => `Removed ${filter}`,
    changed: (field, value) => `${field} changed to ${value}`,
    any: "any",
    allCleared: "All filters cleared",
  },
  tabs: { scrollLeft: "Scroll tabs left", scrollRight: "Scroll tabs right" },
  passwordField: { showPassword: "Show password", hidePassword: "Hide password" },
  table: {
    caption: "Data table",
    empty: "No rows to show",
    itemName: { one: "row", other: "rows" },
    selected: "selected",
    ascending: "ascending",
    descending: "descending",
    sortedBy: (column, direction) => `Sorted by ${column}, ${direction}`,
    sortBy: (column, current) => `Sort by ${column}${current ? `, currently ${current}` : ""}`,
    someSelected: (count, total) => `${count} of ${total} selected`,
    selectionCleared: "Selection cleared",
    selectAll: "Select all rows",
    selectRow: name => `Select ${name}`,
    clearSelection: "Clear selection",
  },
  json: {
    label: "JSON",
    search: "Search JSON",
    searchPlaceholder: "Search keys and values",
    previousMatch: "Previous match",
    nextMatch: "Next match",
    expandAll: "Expand all",
    collapseAll: "Collapse all",
    copyValue: "Copy value",
    copyPath: "Copy path",
    copied: "Copied",
    copyFailed: "Copy failed",
    copiedPath: path => `Copied path ${path}`,
    copiedValue: path => `Copied value of ${path}`,
    items: count => plural(count, "item", "items"),
    keys: count => plural(count, "key", "keys"),
    showMore: count => `Show ${count} more`,
    hidden: count => `${count} hidden`,
  },
  userMenu: {
    signOut: "Sign out",
    signingOut: "Signing out",
    accountMenu: (name, status) => `Account menu, ${name}${status ? `, ${status}` : ""}`,
    status: "Status",
    theme: "Theme",
    statuses: { available: "Available", busy: "Busy", away: "Away" },
    themes: { light: "Light", dark: "Dark", system: "System" },
  },
  chat: {
    send: "Send",
    attach: "Attach files",
    attachments: "Attachments",
    removeFile: name => `Remove ${name}`,
    sending: "Sending",
    sent: "Sent",
    delivered: "Delivered",
    read: "Read",
    failed: "Not delivered",
    retry: "Retry",
    readBy: names => `Read by ${names.join(", ")}`,
    typing: names => names.length === 1 ? `${firstName(names[0]!)} is typing` : names.length === 2 ? `${firstName(names[0]!)} and ${firstName(names[1]!)} are typing` : "Several people are typing",
    newMessages: count => `${count} new ${count === 1 ? "message" : "messages"}`,
    jumpToLatest: "Jump to latest",
    unknownAuthor: "Unknown",
    addReaction: "Add reaction",
    reactions: "Reactions",
    reactWith: emoji => `React with ${emoji}`,
    reactionCount: (emoji, count, includesYou) => `${emoji} ${count}${includesYou ? ", including you" : ""}`,
    placeholder: "Message",
    label: "Conversation",
  },
  sidebarRail: {
    expand: "Expand sidebar",
    collapse: "Collapse sidebar",
    expanded: "Sidebar expanded",
    collapsed: "Sidebar collapsed",
    openNavigation: "Open navigation",
    closeNavigation: "Close navigation",
    navigation: "Navigation",
    breadcrumb: "Breadcrumb",
    newItems: "new",
  },
};

/** Each group of `given` over the same group of `base`, so an app can translate a few words of a group. */
export function mergeArcMessages(base: ArcMessages, given?: ArcMessagesInput): ArcMessages {
  if (!given) return base;
  const out = { ...base } as Record<string, unknown>;
  for (const [key, value] of Object.entries(given)) {
    if (value !== undefined) out[key] = { ...(base[key as keyof ArcMessages] as object), ...(value as object) };
  }
  return out as unknown as ArcMessages;
}

/** What ArcProvider takes: any group, and any words inside it. */
export type ArcMessagesInput = { [K in keyof ArcMessages]?: Partial<ArcMessages[K]> };
