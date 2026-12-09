import { t } from "@/config/text";
import type { MetadataRoute } from "next";
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: t.brand,
    short_name: t.brand,
    lang: "ru",
    start_url: "/",
    display: "standalone",
    background_color: "#f5f6f1",
    theme_color: "#193d36",
    icons: [192, 512].map((n) => ({
      src: "/icon-" + n + ".png",
      sizes: n + "x" + n,
      type: "image/png",
      purpose: "any maskable" as "any",
    })),
  };
}
