import { createFileRoute } from "@tanstack/react-router";
import { BOOKS_PER_FILE, bookEntries, xmlFor, xmlResponse } from "@/lib/sitemap-entries";

const PART = 2;

export const Route = createFileRoute("/sitemap-books-2.xml")({
  server: {
    handlers: {
      GET: async () => {
        const all = await bookEntries();
        const slice = all.slice((PART - 1) * BOOKS_PER_FILE, PART * BOOKS_PER_FILE);
        return xmlResponse(xmlFor(slice));
      },
    },
  },
});
