import { auth, defineMcp } from "@lovable.dev/mcp-js";
import myProfile from "./tools/my-profile";
import listBooks from "./tools/list-books";
import listChannels from "./tools/list-channels";
import listAnnouncements from "./tools/list-announcements";
import listIslamicContent from "./tools/daily-content";
import createSupportTicket from "./tools/create-support-ticket";
import mySupportTickets from "./tools/my-support-tickets";

const projectRef = import.meta.env['VITE_SUPABASE_PROJECT_ID'] ?? "project-ref-unset";

export default defineMcp({
  name: "mansitk-webas",
  title: "mansitk-webas",
  version: "0.1.0",
  instructions:
    "Tools for منصة ابدأ للتعلم (Ebda2 learning platform). Read the signed-in student's profile, browse the PDF library, teacher YouTube channels, announcements, Quran verses and hadiths, and open or track technical-support tickets.",
  auth: auth.oauth.issuer({
    issuer: `https://${projectRef}.supabase.co/auth/v1`,
    acceptedAudiences: "authenticated",
  }),
  tools: [
    myProfile,
    listBooks,
    listChannels,
    listAnnouncements,
    listIslamicContent,
    createSupportTicket,
    mySupportTickets,
  ],
});
