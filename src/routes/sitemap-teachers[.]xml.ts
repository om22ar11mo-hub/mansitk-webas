import { createFileRoute } from "@tanstack/react-router";
import { teacherEntries, xmlFor, xmlResponse } from "@/lib/sitemap-entries";

export const Route = createFileRoute("/sitemap-teachers.xml")({
  server: {
    handlers: {
      GET: async () => xmlResponse(xmlFor(await teacherEntries())),
    },
  },
});
