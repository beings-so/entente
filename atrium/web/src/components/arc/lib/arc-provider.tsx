"use client";

/**
 * Lets an app swap the link and image elements Arc components render (kuratlielia/uiarc#13).
 *
 * Without a provider, Arc renders a plain `<a>` and `<img>`, so components work in any React app (Vite, Remix, Astro,
 * plain React). Wrap the app once to use your framework's or your own components instead:
 *
 *   import Link from "next/link";
 *   import Image from "next/image";
 *   import { ArcProvider } from "@/components/arc/lib/arc-provider";
 *
 *   <ArcProvider link={Link} image={Image}>{children}</ArcProvider>
 *
 * Any component that accepts these props works, such as a locale-aware Link from next-intl or a React Router Link
 * wrapped to map `href` to `to`.
 *
 * The provider also carries the words Arc components show on their own (see arc-messages.ts) and the locale they
 * format dates and numbers in, so an app can translate them once:
 *
 *   <ArcProvider messages={{ dialog: { close: "Fechar" } }} locale="pt-BR">{children}</ArcProvider>
 */
import { createContext, createElement, useContext, useMemo, type AnchorHTMLAttributes, type ComponentType, type ImgHTMLAttributes, type ReactNode, type Ref } from "react";
import { defaultArcMessages, mergeArcMessages, type ArcMessages, type ArcMessagesInput } from "./arc-messages";

/** The props Arc passes to a link: an href plus ordinary anchor attributes. */
export interface ArcLinkProps extends AnchorHTMLAttributes<HTMLAnchorElement> {
  href: string;
  ref?: Ref<HTMLAnchorElement>;
}

/**
 * The props Arc passes to an image. A subset of next/image's props, so next/image can be passed as is: either `fill`
 * (cover the positioned parent) or `width` and `height`, plus `sizes` and `priority` as hints.
 */
export interface ArcImageProps extends Omit<ImgHTMLAttributes<HTMLImageElement>, "src" | "alt" | "width" | "height" | "loading" | "srcSet"> {
  src: string;
  alt: string;
  width?: number;
  height?: number;
  /** Fills the nearest positioned parent, like next/image's `fill`. */
  fill?: boolean;
  /** Loads the image eagerly with high priority, like next/image's `priority`. */
  priority?: boolean;
  loading?: "eager" | "lazy";
  ref?: Ref<HTMLImageElement>;
}

export type ArcLinkComponent = ComponentType<ArcLinkProps>;
export type ArcImageComponent = ComponentType<ArcImageProps>;

/** The default link: a plain anchor. */
export function ArcAnchor(props: ArcLinkProps) {
  return <a {...props} />;
}

const fillStyle = { position: "absolute", inset: 0, width: "100%", height: "100%" } as const;

/** The default image: a plain, lazily decoded `<img>` that understands `fill` and `priority`. */
export function ArcImg({ alt, fill, priority, loading, style, ...props }: ArcImageProps) {
  // eslint-disable-next-line @next/next/no-img-element -- the framework-free default; pass next/image through ArcProvider instead.
  return <img alt={alt} decoding="async" {...props} loading={loading ?? (priority ? "eager" : "lazy")} fetchPriority={priority ? "high" : props.fetchPriority} style={fill ? { ...fillStyle, ...style } : style} />;
}

interface ArcComponents {
  link: ArcLinkComponent;
  image: ArcImageComponent;
  messages: ArcMessages;
  locale: string;
}

const ArcContext = createContext<ArcComponents>({ link: ArcAnchor, image: ArcImg, messages: defaultArcMessages, locale: "en-US" });

export interface ArcProviderProps {
  /** The link component Arc renders for navigation, such as next/link or your own wrapped Link. Defaults to `<a>`. */
  link?: ArcLinkComponent;
  /** The image component Arc renders for photos, such as next/image. Defaults to `<img>`. */
  image?: ArcImageComponent;
  /** Words Arc components show on their own, translated or reworded. Groups and words left out keep the parent's. */
  messages?: ArcMessagesInput;
  /** The BCP 47 locale for dates, times and numbers, such as "pt-BR". Defaults to "en-US". */
  locale?: string;
  children: ReactNode;
}

/** Sets the link and image components, words and locale for every Arc component inside it. Nested providers inherit what they do not set. */
export function ArcProvider({ link, image, messages, locale, children }: ArcProviderProps) {
  const parent = useContext(ArcContext);
  const value = useMemo(
    () => ({ link: link ?? parent.link, image: image ?? parent.image, messages: mergeArcMessages(parent.messages, messages), locale: locale ?? parent.locale }),
    [link, image, messages, locale, parent],
  );
  return <ArcContext.Provider value={value}>{children}</ArcContext.Provider>;
}

/** The link component from the nearest ArcProvider, or a plain anchor. */
export const useArcLink = () => useContext(ArcContext).link;
/** The image component from the nearest ArcProvider, or a plain img. */
export const useArcImage = () => useContext(ArcContext).image;
/** The words from the nearest ArcProvider, or the English defaults. */
export const useArcMessages = () => useContext(ArcContext).messages;
/** The locale from the nearest ArcProvider, or "en-US". */
export const useArcLocale = () => useContext(ArcContext).locale;

/** What Arc components render for a link: the provider's link component, or a plain anchor. */
export function ArcLink(props: ArcLinkProps) {
  return createElement(useArcLink(), props);
}

/** What Arc components render for an image: the provider's image component, or a plain img. */
export function ArcImage(props: ArcImageProps) {
  return createElement(useArcImage(), props);
}
