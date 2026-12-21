import { createFileRoute } from "@tanstack/react-router";
import { pageEntries, xmlFor, xmlResponse } from "@/lib/sitemap-entries";

export const Route = createFileRoute("/sitemap-pages.xml")({
  server: {
    handlers: {
      GET: async () => xmlResponse(xmlFor(await pageEntries())),
    },
  },
});
