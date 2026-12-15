"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactElement, type ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import * as TooltipPrimitive from "@radix-ui/react-tooltip";
import { AnimatePresence, LayoutGroup, motion, useMotionValue, useReducedMotion, useTransform, type Transition } from "motion/react";
import { X, type LucideIcon } from "lucide-react";
import { ArcLink, useArcMessages } from "../../lib/arc-provider";
import { motionTokens } from "../../lib/motion-tokens";
import { Tooltip } from "../../tooltip/tooltip";
import styles from "./sidebar-rail.module.css";

// Arc's sidebar-rail block (uiarc.dev/components/blocks/sidebar-rail), turned from a demo into the app's frame:
// the sections, the account and the page come in as props, rows and the trail can be links, the control that folds
// the sidebar sits in its top corner, and the person's choice to fold it is kept in the browser. Folding, the
// floating panel, the phone sheet and the motion are the block's.

const FULL = 248;
const RAIL = 64;
/** Below this shell width the sidebar leaves the layout and opens as a sheet. Matches the container query in the CSS. */
const COMPACT = 480;
/** Below this shell width the opened sidebar floats over the page from the rail instead of squeezing it, the way a tablet drawer does. */
const FLOAT = 640;
/** Below this shell width the sidebar starts as the icon rail, so the page keeps room to read. It can still be opened. */
const ROOMY = 760;
/** How long a picked row's highlight gets to land before a floating panel or sheet slides away. */
const SETTLE_MS = 200;

/** Only the person's own choice is kept: a rail forced by a narrow window, or a panel floating over the page, is not. */
const COLLAPSED_KEY = "arc-sidebar-rail-collapsed";
const remembered = {
  collapsed: () => { try { return localStorage.getItem(COLLAPSED_KEY) === "1"; } catch { return false; } },
  setCollapsed: (value: boolean) => { try { localStorage.setItem(COLLAPSED_KEY, value ? "1" : "0"); } catch { /* no storage: it holds for this page only */ } },
};

/** A row of the sidebar. With `href` it renders as a link (through ArcProvider), so a modifier click opens a new tab. */
export type Entry = {
  id: string;
  label: string;
  icon?: LucideIcon;
  href?: string;
  /** A count on the right, such as things waiting on the person. On the rail it becomes a dot. */
  count?: number;
  /** What the count counts, for the tooltip and screen readers ("4 waiting"). Defaults to the provider's "new". */
  countLabel?: string;
};
export type Section = { id: string; heading?: string; items: Entry[] };
/** A step of the trail in the top bar. Every step but the last is a link back when it has `href`; the last is the page itself. */
export type Crumb = { label: string; href?: string };

export interface SidebarRailProps {
  /** The product's name at the top of the sidebar, a line under it such as the version, and an optional mark before it. */
  brand: { name: string; detail?: string; mark?: ReactNode };
  sections: Section[];
  /** Rows held at the bottom of the navigation, above the account. */
  footer?: Entry[];
  /** The account at the foot of the sidebar, usually a UserMenu. On a phone-width shell it moves to the end of the top bar. */
  profile: (state: { collapsed: boolean }) => ReactNode;
  active: string;
  /** Called when a row is picked. Rows with `href` navigate on their own. */
  onSelect?: (id: string) => void;
  crumbs?: Crumb[];
  /** Beside the trail, after its last step: a small control about the page, such as what it is for. */
  trailEnd?: ReactNode;
  topbarEnd?: ReactNode;
  /** The page fills the area under the top bar edge to edge, such as a canvas, instead of scrolling in it. */
  bleed?: boolean;
  children: ReactNode;
}

const curve = (points: readonly number[]) => [...points] as [number, number, number, number];
const instant: Transition = { duration: 0 };

/** Labels leave quickly so they are gone a beat before the rail settles, and return a beat after the width starts opening. */
function labelTiming(collapsed: boolean, reduce: boolean): Transition {
  if (reduce) return instant;
  return collapsed ? { duration: .14, ease: curve(motionTokens.ease.standard) } : { duration: .24, delay: .1, ease: curve(motionTokens.ease.enter) };
}

/** Rail-only marks (dividers and dots) arrive once the labels have cleared, and leave first when the rail opens. */
function markTiming(collapsed: boolean, reduce: boolean): Transition {
  if (reduce) return instant;
  return collapsed ? { duration: .2, delay: .16, ease: curve(motionTokens.ease.enter) } : { duration: .1, ease: curve(motionTokens.ease.standard) };
}

function RailTip({ enabled, label, note, children }: { enabled: boolean; label: string; note?: string; children: ReactElement }) {
  const [open, setOpen] = useState(false);
  // Opening the rail while a tip is open should not leave it armed for the next collapse.
  if (!enabled && open) setOpen(false);
  return <TooltipPrimitive.Root open={enabled && open} onOpenChange={next => setOpen(next && enabled)}>
    <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Content className={styles.tip} side="right" sideOffset={14} collisionPadding={8}>{label}{note && <span className={styles.tipNote}>{note}</span>}</TooltipPrimitive.Content>
    </TooltipPrimitive.Portal>
  </TooltipPrimitive.Root>;
}

type RowProps = { entry: Entry; current: boolean; collapsed: boolean; tips: boolean; layoutId: string; reduce: boolean; onClick: () => void };

function NavRow({ entry, current, collapsed, tips, layoutId, reduce, onClick }: RowProps) {
  const Icon = entry.icon;
  const fade = labelTiming(collapsed, reduce);
  const mark = markTiming(collapsed, reduce);
  const words = useArcMessages().sidebarRail;
  const note = entry.count ? `${entry.count} ${entry.countLabel ?? words.newItems}` : undefined;
  const className = [styles.item, current ? styles.lit : ""].filter(Boolean).join(" ");
  const inner = <>
    {current && <motion.span layoutId={layoutId} className={styles.highlight} style={{ borderRadius: 10 }} transition={reduce ? instant : motionTokens.spring.morph} />}
    {Icon && <Icon className={styles.icon} size={16} strokeWidth={1.75} aria-hidden="true" />}
    <motion.span className={styles.label} initial={false} animate={{ opacity: collapsed ? 0 : 1, x: collapsed ? -6 : 0 }} transition={fade}>{entry.label}{note && <span className={styles.srOnly}>, {note}</span>}</motion.span>
    {entry.count ? <>
      <motion.span className={styles.count} aria-hidden="true" initial={false} animate={{ opacity: collapsed ? 0 : 1 }} transition={fade}>{entry.count > 99 ? "99+" : entry.count}</motion.span>
      <motion.span className={styles.dot} aria-hidden="true" initial={false} animate={{ opacity: collapsed ? 1 : 0, scale: collapsed ? 1 : .3 }} transition={collapsed && !reduce ? { ...motionTokens.spring.snappy, delay: .16 } : mark} />
    </> : null}
  </>;
  return <RailTip enabled={tips} label={entry.label} note={note}>
    {entry.href
      ? <ArcLink href={entry.href} className={className} aria-current={current ? "page" : undefined} onClick={onClick}>{inner}</ArcLink>
      : <button type="button" className={className} aria-current={current ? "page" : undefined} onClick={onClick}>{inner}</button>}
  </RailTip>;
}

type NavProps = { variant: "side" | "sheet"; baseId: string; label: string; sections: Section[]; footer: Entry[]; collapsed: boolean; active: string; reduce: boolean; onSelect: (id: string) => void };

function Navigation({ variant, baseId, label, sections, footer, collapsed, active, reduce, onSelect }: NavProps) {
  const shared = { collapsed, tips: variant === "side" && collapsed, layoutId: `${variant}-active`, reduce };
  const fade = labelTiming(collapsed, reduce);
  const mark = markTiming(collapsed, reduce);
  const row = (entry: Entry) => <li key={entry.id}><NavRow entry={entry} current={active === entry.id} onClick={() => onSelect(entry.id)} {...shared} /></li>;
  return <motion.nav className={styles.nav} aria-label={label} layoutScroll>
    {sections.map(section => {
      const headingId = `${baseId}-${variant}-${section.id}`;
      return <div key={section.id} className={styles.section} role={section.heading ? "group" : undefined} aria-labelledby={section.heading ? headingId : undefined}>
        {section.heading && <motion.div className={styles.heading} initial={false} animate={{ height: collapsed ? 17 : 32 }} transition={reduce ? instant : motionTokens.spring.smooth}>
          <motion.span id={headingId} className={styles.headingText} initial={false} animate={{ opacity: collapsed ? 0 : 1, x: collapsed ? -6 : 0 }} transition={fade}>{section.heading}</motion.span>
          <motion.span className={styles.divider} aria-hidden="true" initial={false} animate={{ opacity: collapsed ? 1 : 0, scaleX: collapsed ? 1 : .3 }} transition={mark} />
        </motion.div>}
        <ul className={styles.list} role="list">{section.items.map(row)}</ul>
      </div>;
    })}
    {footer.length > 0 && <ul className={`${styles.list} ${styles.footerList}`} role="list">{footer.map(row)}</ul>}
  </motion.nav>;
}

function Brand({ brand, collapsed, reduce }: { brand: SidebarRailProps["brand"]; collapsed: boolean; reduce: boolean }) {
  return <div className={styles.brand}>
    {brand.mark}
    <motion.span className={styles.stack} initial={false} animate={{ opacity: collapsed ? 0 : 1, x: collapsed ? -6 : 0 }} transition={labelTiming(collapsed, reduce)}><strong>{brand.name}</strong>{brand.detail && <span>{brand.detail}</span>}</motion.span>
  </div>;
}

/** The divider in the panel icon slides with the sidebar, so the control shows what it is about to do. */
function PanelGlyph({ collapsed, reduce }: { collapsed: boolean; reduce: boolean }) {
  return <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
    <rect x="2.75" y="3.75" width="14.5" height="12.5" rx="3.5" />
    <motion.path d="M8.25 4.25v11.5" initial={false} animate={{ x: collapsed ? -2.5 : 0 }} transition={reduce ? instant : motionTokens.spring.smooth} />
  </svg>;
}

export function SidebarRail({ brand, sections, footer = [], profile, active, onSelect, crumbs, trailEnd, topbarEnd, bleed = false, children }: SidebarRailProps) {
  const baseId = useId();
  const prefersReduced = !!useReducedMotion();
  // The first measurement settles the layout before paint, so it never animates.
  const [settling, setSettling] = useState(true);
  const reduce = prefersReduced || settling;
  const [collapsed, setCollapsed] = useState(false);
  const [floating, setFloating] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [frame, setFrame] = useState<HTMLElement | null>(null);
  const [status, setStatus] = useState("");
  const sheet = useRef<HTMLDivElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const dragging = useRef(false);
  const closeTimer = useRef(0);
  const sidebarId = `${baseId}-sidebar`;
  const label = brand.name;
  const words = useArcMessages().sidebarRail;

  function setRail(next: boolean) {
    setCollapsed(next);
    // A panel opened over the page on a mid-width window folds by itself, so it is not the person's choice.
    if (!floating) remembered.setCollapsed(next);
    setStatus(next ? words.collapsed : words.expanded);
  }

  // The [ shortcut toggles the rail, or the sheet when the shell is narrow. It stays out of text fields.
  useEffect(() => {
    if (!frame) return;
    function onKey(event: KeyboardEvent) {
      if (event.key !== "[" || event.metaKey || event.ctrlKey || event.altKey || event.defaultPrevented || !frame) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
      event.preventDefault();
      if (frame.clientWidth < COMPACT) { setSheetOpen(!sheetOpen); return; }
      setRail(!collapsed);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // A mid-width shell starts on the rail; crossing the threshold later folds or opens it once, and a sheet has no place in the wide layout.
  const roomy = useRef<boolean | null>(null);
  useLayoutEffect(() => {
    if (!frame) return;
    const fit = () => {
      const width = frame.clientWidth;
      if (width >= COMPACT) setSheetOpen(false);
      const floats = width >= COMPACT && width < FLOAT;
      setFloating(floats);
      const next = width >= ROOMY;
      if (roomy.current !== next) { roomy.current = next; setCollapsed(!next || remembered.collapsed()); }
      // A panel left open while the shell narrows would cover the page, so it folds back to the rail.
      else if (floats) setCollapsed(true);
    };
    fit();
    const settle = requestAnimationFrame(() => setSettling(false));
    const observer = new ResizeObserver(fit);
    observer.observe(frame);
    return () => { observer.disconnect(); cancelAnimationFrame(settle); };
  }, [frame]);

  useEffect(() => () => window.clearTimeout(closeTimer.current), []);

  const overlaid = floating && !collapsed;

  function fold() {
    setCollapsed(true);
    setStatus(words.collapsed);
  }

  function select(id: string, fromSheet = false) {
    if (fromSheet && dragging.current) return;
    onSelect?.(id);
    if (!fromSheet && !overlaid) return;
    // Let the highlight arrive before the sheet or the floating panel slides away.
    window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => (fromSheet ? setSheetOpen(false) : setCollapsed(true)), reduce ? 0 : SETTLE_MS);
  }

  // The scrim follows the sheet, so a drag to dismiss lightens the page under the finger instead of waiting for release.
  const sheetX = useMotionValue<number | string>("-100%");
  const scrimOpacity = useTransform(sheetX, value => {
    const width = sheet.current?.offsetWidth || 288;
    const shift = typeof value === "number" ? value / width : value.endsWith("%") ? parseFloat(value) / 100 : parseFloat(value) / width;
    return Math.min(1, Math.max(0, 1 + (Number.isFinite(shift) ? shift : -1)));
  });

  const toggleLabel = collapsed ? words.expand : words.collapse;

  return <LayoutGroup id={baseId}>
    <TooltipPrimitive.Provider delayDuration={250} skipDelayDuration={300}>
      <div ref={setFrame} className={styles.shell} onKeyDown={event => { if (event.key === "Escape" && overlaid && !event.defaultPrevented) { event.preventDefault(); fold(); } }}>
        {/* The slot holds the sidebar's place in the row. On a floating shell it keeps the rail's width and the panel opens over the page. */}
        <motion.div className={styles.slot} initial={false} animate={{ width: floating || collapsed ? RAIL : FULL }} transition={reduce ? instant : motionTokens.spring.smooth}>
          <motion.aside id={sidebarId} className={styles.sidebar} initial={false} animate={{ width: collapsed ? RAIL : FULL }} transition={reduce ? instant : motionTokens.spring.smooth} data-collapsed={collapsed || undefined} data-floating={overlaid || undefined}>
            <div className={styles.head}>
              <Brand brand={brand} collapsed={collapsed} reduce={reduce} />
              {/* The control rides the sidebar's edge: in the top corner when open, on the icons' axis on the rail. */}
              <motion.div className={styles.toggleSlot} initial={false} animate={{ x: collapsed ? 0 : FULL - RAIL }} transition={reduce ? instant : motionTokens.spring.smooth}>
                <Tooltip side={collapsed ? "right" : "bottom"} content={<span className={styles.shortcut}>{toggleLabel}<kbd>[</kbd></span>}>
                  <button type="button" className={styles.iconButton} aria-label={toggleLabel} aria-expanded={!collapsed} aria-controls={sidebarId} aria-keyshortcuts="[" onClick={() => setRail(!collapsed)}><PanelGlyph collapsed={collapsed} reduce={reduce} /></button>
                </Tooltip>
              </motion.div>
            </div>
            <Navigation variant="side" baseId={baseId} label={label} sections={sections} footer={footer} collapsed={collapsed} active={active} reduce={reduce} onSelect={id => select(id)} />
            <div className={styles.profile}>{profile({ collapsed })}</div>
          </motion.aside>
        </motion.div>
        <AnimatePresence>
          {overlaid && <motion.div key="float-scrim" className={`${styles.scrim} ${styles.floatScrim}`} aria-hidden="true" onClick={fold} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={reduce ? instant : { duration: motionTokens.duration.standard, ease: curve(motionTokens.ease.standard) }} />}
        </AnimatePresence>

        <div className={styles.main}>
          <header className={styles.topbar}>
            <button ref={menuButton} type="button" className={`${styles.iconButton} ${styles.menuButton}`} aria-label={words.openNavigation} aria-haspopup="dialog" aria-expanded={sheetOpen} aria-keyshortcuts="[" onClick={() => setSheetOpen(true)}><PanelGlyph collapsed={false} reduce={reduce} /></button>
            {crumbs && crumbs.length > 0 && <div className={styles.trail}><nav className={styles.crumbs} aria-label={words.breadcrumb}>
              <ol>
                {crumbs.map((crumb, index) => {
                  const last = index === crumbs.length - 1;
                  const className = [index === 0 && !last ? styles.crumbRoot : "", last ? styles.crumbCurrent : ""].filter(Boolean).join(" ") || undefined;
                  return <li key={index} className={className}>
                    {last ? <span aria-current="page">{crumb.label}</span>
                      : crumb.href ? <ArcLink href={crumb.href} className={styles.crumbLink}>{crumb.label}</ArcLink>
                      : <span className={styles.crumbText}>{crumb.label}</span>}
                  </li>;
                })}
              </ol>
            </nav>{trailEnd && <div className={styles.trailEnd}>{trailEnd}</div>}</div>}
            {topbarEnd && <div className={styles.topbarEnd}>{topbarEnd}</div>}
            <div className={styles.compactProfile}>{profile({ collapsed: true })}</div>
          </header>

          <main className={bleed ? styles.bleed : styles.content}>{children}</main>
          <p className={styles.srOnly} role="status" aria-live="polite">{status}</p>
        </div>

        <Dialog.Root open={sheetOpen} onOpenChange={setSheetOpen}>
          <AnimatePresence>
            {sheetOpen && frame && <Dialog.Portal forceMount container={frame}>
              <Dialog.Overlay asChild forceMount><motion.div className={styles.scrim} style={{ opacity: scrimOpacity }} /></Dialog.Overlay>
              <Dialog.Content asChild forceMount aria-describedby={undefined} onCloseAutoFocus={event => { event.preventDefault(); menuButton.current?.focus({ preventScroll: true }); }} onOpenAutoFocus={event => { const current = sheet.current?.querySelector<HTMLElement>("[aria-current='page']"); if (current) { event.preventDefault(); current.focus(); } }}>
                <motion.div ref={sheet} className={styles.sheet} style={{ x: sheetX }} initial={{ x: "-100%" }} animate={{ x: 0 }} exit={{ x: "-100%" }} transition={reduce ? instant : motionTokens.spring.smooth}
                  drag={prefersReduced ? false : "x"} dragConstraints={{ left: 0, right: 0 }} dragElastic={{ left: .9, right: .04 }} dragMomentum={false}
                  onDragStart={() => { dragging.current = true; sheet.current?.setAttribute("data-dragging", ""); }}
                  onDragEnd={(_, info) => { sheet.current?.removeAttribute("data-dragging"); window.setTimeout(() => { dragging.current = false; }, 0); if (info.offset.x < -72 || info.velocity.x < -480) setSheetOpen(false); }}>
                  <Dialog.Title className={styles.srOnly}>{words.navigation}</Dialog.Title>
                  <div className={styles.sheetHead}>
                    <Brand brand={brand} collapsed={false} reduce={reduce} />
                    <Dialog.Close asChild><button type="button" className={styles.iconButton} aria-label={words.closeNavigation}><X size={18} strokeWidth={1.75} aria-hidden="true" /></button></Dialog.Close>
                  </div>
                  <Navigation variant="sheet" baseId={baseId} label={label} sections={sections} footer={footer} collapsed={false} active={active} reduce={reduce} onSelect={id => select(id, true)} />
                </motion.div>
              </Dialog.Content>
            </Dialog.Portal>}
          </AnimatePresence>
        </Dialog.Root>
      </div>
    </TooltipPrimitive.Provider>
  </LayoutGroup>;
}

export default SidebarRail;
