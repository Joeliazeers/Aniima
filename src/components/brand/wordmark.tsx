import Image from "next/image";

/**
 * The aniima logo, ink picked by theme in globals.css. The link around it carries the accessible name.
 * Eager: it is in the header of every page and often the LCP; both files are a few KB.
 */
export function Wordmark({ className }: { className?: string }) {
  return (
    <>
      <Image
        src="/wordmark-light.webp"
        alt="aniima"
        width={400}
        height={120}
        loading="eager"
        className={`wordmark-on-dark ${className ?? ""}`}
      />
      <Image
        src="/wordmark.webp"
        alt="aniima"
        width={400}
        height={120}
        loading="eager"
        className={`wordmark-on-light ${className ?? ""}`}
      />
    </>
  );
}
