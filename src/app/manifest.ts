import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "aniima",
    short_name: "aniima",
    description: "Discover. Track. Connect.",
    start_url: "/home",
    display: "standalone",
    background_color: "#010102",
    theme_color: "#7556ee",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
