import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "FITR8 | AI fitness coach",
    short_name: "FITR8",
    description:
      "Snap your meals, hit your goal. Calorie tracking and adaptive workouts for Indian food.",
    start_url: "/home",
    display: "standalone",
    // Black like the app icons and splash (docs/DESIGN.md "Brand"); was the old purple.
    background_color: "#000000",
    theme_color: "#000000",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      {
        src: "/icons/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
