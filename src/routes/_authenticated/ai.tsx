import { findBookLink, setBookLinks, BOOK_MARKER } from "@/lib/book-links";
import { Link, createFileRoute } from "@tanstack/react-router";
import { Component, useState, useRef, useEffect, type ReactNode } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  Send,
  Paperclip,
  X,
  Bot,
  User,
  Copy,
  Plus,
  History,
  Trash2,
  Mic,
  MicOff,
  FileText,
  Video,
  Code2,
  Square,
  ExternalLink,
  Camera,
  FileDown,
} from "lucide-react";
import { toast } from "sonner";
import { exportDocToPdf } from "@/lib/export-pdf";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { askAiAssistant } from "@/lib/ai.functions";
import { getAiFileUrl, deleteAiFile } from "@/lib/ai-files.functions";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";

export const Route = createFileRoute("/_authenticated/ai")({
  head: () => ({
    meta: [
      { title: "أبو العريف ✨ | منصتك" },
      { name: "description", content: "رفيقك الدراسي لشرح الدروس والمسائل والأكواد وتلخيص الملفات." },
    ],
  }),
  component: AiChatPage,
});

interface FileItem {
  id: string;
  name: string;
  type: "image" | "pdf" | "video" | "file";
  preview?: string;
  content?: string;
  /** R2 object key under ai/<userId>/ — بيفضل صالح بعد إعادة تحميل الصفحة */
  key?: string;
  size?: number;
}

interface ChatMessage {
  id: string;
  sender: "user" | "ai";
  text: string;
  attachments?: FileItem[];
  time: string;
}

interface ChatSession {
  id: string;
  title: string;
  date: string;
  messages: ChatMessage[];
}



type MsgBlock =
  | { kind: "p"; text: string }
  | { kind: "ul"; items: string[] }
  | { kind: "ol"; items: string[] }
  | { kind: "h"; text: string };

/** يحوّل نص الرد لعناصر عرض منظمة (نقاط، ترقيم، عناوين) بدل ما الرموز تظهر خام. */
function parseMessageBlocks(text: string): MsgBlock[] {
  const blocks: MsgBlock[] = [];
  let buffer: string[] = [];

  const flush = () => {
    const joined = buffer.join("\n").trim();
    if (joined) blocks.push({ kind: "p", text: joined });
    buffer = [];
  };

  // لو الموديل بعت جدول بمسافات واسعة بدل |، نحوّلها لفاصل مقروء
  const normalized = text.replace(/(\S)[ \t]{3,}/g, "$1 — ");
  for (const rawLine of normalized.split("\n")) {
    const line = rawLine.replace(/\s+$/, "");
    const trimmed = line.trim();
    if (!trimmed) {
      flush();
      continue;
    }
    if (/^-{3,}$/.test(trimmed)) {
      flush();
      continue;
    }
    // لو الموديل بعت جدول برموز | رغم التعليمات، يتحول لنقاط عادية
    if (trimmed.includes("|") && /^[|\s:\-]+$/.test(trimmed)) {
      flush();
      continue;
    }
    // سطر جدول حتى لو من غير | في الأول والآخر
    if ((trimmed.match(/\|/g) || []).length >= 2 || (trimmed.startsWith("|") && trimmed.endsWith("|"))) {
      const cells = trimmed.replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim()).filter(Boolean);
      if (cells.length) {
        const last = blocks[blocks.length - 1];
        if (last && last.kind === "ul") last.items.push(cells.join(" — "));
        else blocks.push({ kind: "ul", items: [cells.join(" — ")] });
      }
      continue;
    }
    const heading = trimmed.match(/^#{1,6}\s*(.+)$/);
    if (heading) {
      flush();
      blocks.push({ kind: "h", text: heading[1] });
      continue;
    }
    const bullet = trimmed.match(/^[•\-*]\s+(.+)$/);
    if (bullet) {
      flush();
      const last = blocks[blocks.length - 1];
      if (last && last.kind === "ul") last.items.push(bullet[1]);
      else blocks.push({ kind: "ul", items: [bullet[1]] });
      continue;
    }
    const numbered = trimmed.match(/^\d+[.)]\s+(.+)$/);
    if (numbered) {
      flush();
      const last = blocks[blocks.length - 1];
      if (last && last.kind === "ol") last.items.push(numbered[1]);
      else blocks.push({ kind: "ol", items: [numbered[1]] });
      continue;
    }
    buffer.push(line);
  }
  flush();
  return blocks;
}

/** شبكة أمان: أي خطأ في عرض رسالة يظهر كسطر صغير بدل ما الصفحة كلها تقع. */
class ChatErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { failed: false };
  }
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    console.error("chat render failed", error);
  }
  render() {
    if (this.state.failed) {
      return (
        <p className="rounded-xl bg-surface px-3 py-2 text-center text-xs text-muted-foreground">
          حصلت مشكلة في عرض الرسالة دي — جرّب تسأل تاني.
        </p>
      );
    }
    return this.props.children;
  }
}

/** تنسيق بسيط داخل السطر: **عريض** و `كود` (من غير أي استدعاء ذاتي). */
function renderPlainInline(text: string) {
  // لو فيه علامة كتاب لسه بتتكتب (نصها ناقص) بنشيلها من العرض بدل ما تظهر خام
  const clean = text.replace(/\[\[book:[^\]]*\]?/g, "").replace(/\[\[book:/g, "");
  const pieces = clean.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).filter(Boolean);
  return pieces.map((piece, index) => {
    if (piece.startsWith("**") && piece.endsWith("**") && piece.length > 4) {
      return (
        <strong key={index} className="font-bold">
          {piece.slice(2, -2)}
        </strong>
      );
    }
    if (piece.startsWith("`") && piece.endsWith("`") && piece.length > 2) {
      return (
        <code key={index} dir="ltr" className="rounded bg-muted px-1.5 py-0.5 font-mono text-[0.85em]">
          {piece.slice(1, -1)}
        </code>
      );
    }
    return <span key={index}>{piece}</span>;
  });
}

/** تنسيق داخل السطر + لينكات الكتب: [[book:اسم الكتاب]] تتحول لينك بيفتح الكتاب. */
function renderInline(text: string) {
  if (!text.includes("[[book:")) return renderPlainInline(text);
  const chunks = text.split(/(\[\[book:[^\]]+\]\])/g).filter(Boolean);
  return chunks.map((chunk, index) => {
    const match = /^\[\[book:([^\]]+)\]\]$/.exec(chunk);
    if (!match) {
      // نص عادي (أو علامة لسه بتتكتب) — من غير أي استدعاء ذاتي عشان مفيش تكرار لا نهائي
      return <span key={`t${index}`}>{renderPlainInline(chunk)}</span>;
    }
    const title = match[1].trim();
    const target = findBookLink(title);
    if (!target) return <span key={`b${index}`}>{title}</span>;
    return (
      <Link
        key={`b${index}`}
        to="/read/$bookId"
        params={{ bookId: target.id }}
        className="font-semibold text-primary underline decoration-primary/60 underline-offset-2 hover:text-primary/80"
      >
        {title}
      </Link>
    );
  });
}

function MessageText({ text }: { text: string }) {
  const blocks = parseMessageBlocks(text);
  return (
    <div className="space-y-2">
      {blocks.map((block, index) => {
        if (block.kind === "ul") {
          return (
            <ul key={index} className="list-disc space-y-1 ps-5 marker:text-primary/70">
              {block.items.map((item, i) => (
                <li key={i}>{renderInline(item)}</li>
              ))}
            </ul>
          );
        }
        if (block.kind === "ol") {
          return (
            <ol key={index} className="list-decimal space-y-1 ps-5 marker:text-primary/70">
              {block.items.map((item, i) => (
                <li key={i}>{renderInline(item)}</li>
              ))}
            </ol>
          );
        }
        if (block.kind === "h") {
          return (
            <p key={index} className="font-bold text-primary">
              {renderInline(block.text)}
            </p>
          );
        }
        return (
          <p key={index} className="whitespace-pre-wrap leading-relaxed">
            {renderInline(block.text)}
          </p>
        );
      })}
    </div>
  );
}

function FormattedMessageContent({ text }: { text: string }) {
  const parts = text.split(/(```[\s\S]*?```)/g);

  const copyBlock = (code: string) => {
    navigator.clipboard.writeText(code);
    toast.success("تم نسخ الكود بنجاح!");
  };

  return (
    <div className="space-y-3 text-sm leading-relaxed">
      {parts.map((part, index) => {
        if (part.startsWith("```") && part.endsWith("```")) {
          const lines = part.slice(3, -3).trim().split("\n");
          const firstLine = lines[0].trim();
          const hasLang = /^[a-zA-Z0-9_-]+$/.test(firstLine);
          const lang = hasLang ? firstLine : "code";
          const codeBody = hasLang ? lines.slice(1).join("\n") : lines.join("\n");

          return (
            <div key={index} className="my-2 overflow-hidden rounded-xl border border-border/80 bg-zinc-950 text-zinc-100 shadow-md">
              <div className="flex items-center justify-between border-b border-zinc-800 bg-zinc-900/90 px-3 py-1.5 text-xs text-zinc-400">
                <span className="flex items-center gap-1.5 font-mono">
                  <Code2 className="size-3.5 text-primary" />
                  {lang}
                </span>
                <button
                  type="button"
                  onClick={() => copyBlock(codeBody)}
                  className="flex items-center gap-1 rounded px-2 py-0.5 hover:bg-zinc-800 text-zinc-300 hover:text-white transition-colors"
                >
                  <Copy className="size-3.5" />
                  نسخ الكود
                </button>
              </div>
              <pre className="p-3 font-mono text-xs overflow-x-auto text-left dir-ltr" dir="ltr">
                <code>{codeBody}</code>
              </pre>
            </div>
          );
        }

        return <MessageText key={index} text={part} />;
      })}
    </div>
  );
}

function AiChatPage() {
  const { profile, user } = useAuth();
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string>("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [attachedFiles, setAttachedFiles] = useState<FileItem[]>([]);
  const [isListening, setIsListening] = useState(false);
  const [loading, setLoading] = useState(false);
  const [streaming, setStreaming] = useState(false);
  const [queue, setQueue] = useState<{ id: string; text: string; files: FileItem[] }[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const camInputRef = useRef<HTMLInputElement>(null);
  // صورة صفحة من الكتاب: بتتبعت مدمجة في الطلب وبتتشال بعد الرد — مش بتتخزن في R2
  const [pageExplain, setPageExplain] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<any>(null);
  const abortRef = useRef<AbortController | null>(null);
  const streamingRef = useRef(false);
  const queueRef = useRef<{ id: string; text: string; files: FileItem[] }[]>([]);
  const messagesRef = useRef<ChatMessage[]>([]);

  const callAi = useServerFn(askAiAssistant);
  const callAiFileUrl = useServerFn(getAiFileUrl);
  const callAiDeleteFile = useServerFn(deleteAiFile);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  // فهرس الكتب: بنستخدمه عشان اسم الكتاب في رد المساعد يبقى لينك بيفتح الكتاب
  useEffect(() => {
    let alive = true;
    void supabase
      .from("books")
      .select("id, title, slug, grade")
      .limit(4000)
      .then(({ data }) => {
        if (!alive || !data) return;
        setBookLinks(data as { id: string; title: string; slug: string | null; grade: string | null }[]);
      });
    return () => {
      alive = false;
    };
  }, []);

  const getPersonalizedWelcome = (name?: string) => {
    const studentName = name?.trim() ? `يا ${name.trim()}` : "";
    return `أهلاً ${studentName}، أنا رفيقك «أبو العريف ✨».\nتستطيع أن تسألني عن أي سؤال أو مسألة في الرياضيات، الفيزياء، الكيمياء، أو البرمجة. كما يمكنك رفع أي صورة، ملف PDF، أو فيديو وسألخصه لك وأشرحه معك خطوة بخطوة وحلله لك.`;
  };

  const timeNow = () =>
    new Date().toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" });

  const welcomeMessage = (id: string): ChatMessage => ({
    id: `welcome-${id}`,
    sender: "ai",
    text: getPersonalizedWelcome(profile?.name),
    time: timeNow(),
  });

  // محادثة جديدة = مسودة لحد أول رسالة، عشان ما نعملش صفوف فاضية في الداتابيز
  const startNewChat = () => {
    setActiveSessionId("");
    setMessages([welcomeMessage("draft")]);
    messagesRef.current = [welcomeMessage("draft")];
    setShowHistory(false);
  };

  const loadConversations = async (selectId?: string) => {
    const { data, error } = await supabase
      .from("ai_conversations")
      .select("id, title, updated_at")
      .eq("user_id", user!.id)
      .order("updated_at", { ascending: false })
      .limit(50);
    if (error) {
      console.error("load conversations:", error);
      return;
    }
    const list: ChatSession[] = (data ?? []).map((c: any) => ({
      id: c.id,
      title: c.title,
      date: new Date(c.updated_at).toLocaleDateString("ar-EG"),
      messages: [],
    }));
    setSessions(list);
    const target = selectId || list[0]?.id;
    if (target) await openConversation(target);
    else startNewChat();
  };

  const refreshSidebar = async () => {
    const { data } = await supabase
      .from("ai_conversations")
      .select("id, title, updated_at")
      .eq("user_id", user!.id)
      .order("updated_at", { ascending: false })
      .limit(50);
    if (!data) return;
    setSessions(
      data.map((c: any) => ({
        id: c.id,
        title: c.title,
        date: new Date(c.updated_at).toLocaleDateString("ar-EG"),
        messages: [],
      }))
    );
  };

  const openConversation = async (id: string) => {
    // تأكيد إن المحادثة بتاعة الطالب اللي داخل — مفيش أي طريقة يفتح محادثة غيره
    if (user) {
      const { data: owner } = await supabase
        .from("ai_conversations")
        .select("id")
        .eq("id", id)
        .eq("user_id", user.id)
        .maybeSingle();
      if (!owner) {
        toast.error("المحادثة دي مش موجودة");
        return;
      }
    }
    setActiveSessionId(id);
    setShowHistory(false);
    const { data, error } = await supabase
      .from("ai_messages")
      .select("id, role, content, attachments, created_at")
      .eq("conversation_id", id)
      .order("created_at");
    if (error) {
      console.error("load messages:", error);
      return;
    }
    const msgs: ChatMessage[] = (data ?? []).map((m: any) => ({
      id: m.id,
      sender: m.role === "user" ? "user" : "ai",
      text: m.content || "",
      attachments:
        Array.isArray(m.attachments) && m.attachments.length > 0 ? m.attachments : undefined,
      time: new Date(m.created_at).toLocaleTimeString("ar-EG", {
        hour: "2-digit",
        minute: "2-digit",
      }),
    }));
    const shown = msgs.length > 0 ? msgs : [welcomeMessage(id)];
    setMessages(shown);
    messagesRef.current = shown;
  };

  useEffect(() => {
    void loadConversations();
  }, []);

  // تحديث الترحيب فور تحميل اسم المستخدم الفعلي من البروفايل
  useEffect(() => {
    if (!profile?.name) return;
    setMessages((prev) =>
      prev.map((m) =>
        m.id.startsWith("welcome") ? { ...m, text: getPersonalizedWelcome(profile.name) } : m
      )
    );
  }, [profile?.name]);



  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  const deleteSession = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!confirm("حذف المحادثة نهائيًا؟")) return;
    const { error } = await supabase.from("ai_conversations").delete().eq("id", id);
    if (error) {
      toast.error("تعذّر حذف المحادثة");
      return;
    }
    toast.success("اتحذفت المحادثة");
    if (activeSessionId === id) startNewChat();
    void loadConversations(activeSessionId === id ? undefined : activeSessionId);
  };

  // استخراج نصوص PDF بطريقة متوافقة تماماً مع الـ Vite Build
  const extractPdfText = async (file: File): Promise<string> => {
    try {
      const pdfjs = await import("pdfjs-dist");
      pdfjs.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`;

      const arrayBuffer = await file.arrayBuffer();
      const pdf = await pdfjs.getDocument({ data: arrayBuffer }).promise;
      let fullText = "";

      const maxPages = Math.min(pdf.numPages, 30);
      for (let i = 1; i <= maxPages; i++) {
        const page = await pdf.getPage(i);
        const textContent = await page.getTextContent();
        const pageText = textContent.items.map((item: any) => item.str || "").join(" ");
        fullText += `\n[صفحة ${i}]:\n${pageText}\n`;
      }
      return fullText.trim() || `[ملف PDF يحتوي على صفحات ممسوحة ضوئياً: ${file.name}]`;
    } catch (err) {
      console.warn("PDF parse fallback:", err);
      return `[ملف PDF مرفق باسم: ${file.name}]`;
    }
  };

  // اسم ملف نظيف للعرض: من غير مسار ولا شرطات سفلية، وبنفس الامتداد
  const cleanFileName = (raw: string) => {
    const base = (raw.split(/[\\/]/).pop() || raw).trim();
    const pretty = base.replace(/_+/g, " ").replace(/\s+/g, " ").trim();
    if (pretty.length <= 48) return pretty;
    const dot = pretty.lastIndexOf(".");
    const ext = dot > 0 && pretty.length - dot <= 8 ? pretty.slice(dot) : "";
    return pretty.slice(0, 48 - ext.length).trim() + ext;
  };

  const AI_MAX_FILE_BYTES = 25 * 1024 * 1024;

  // رفع المرفق على R2 تحت مسار الطالب، ونرجّع الـ key بتاعه
  const uploadAiFile = async (file: File, displayName: string): Promise<string | undefined> => {
    try {
      const key = `ai/${user?.id || "anon"}/${Date.now()}-${Math.random()
        .toString(36)
        .slice(2, 8)}-${displayName.replace(/[^\w\u0600-\u06FF.\- ]+/g, "_")}`;
      // الرفع بيمر على الـ Worker مش من المتصفح لـ R2 مباشرة (CORS بيسمح
      // بـ GET/HEAD بس من دومين الموقع، والـ PUT كان بيقع)
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token;
      const put = await fetch("/api/ai-upload", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": file.type || "application/octet-stream",
          "x-file-key": key,
        },
        body: file,
      });
      if (!put.ok) throw new Error(String(put.status));
      return key;
    } catch (err) {
      console.warn("AI attachment upload failed:", err);
      toast.error(`تعذّر رفع "${displayName}" — هيتبعت نصه بس`);
      return undefined;
    }
  };

  // بنصغّر صورة الصفحة قبل ما تتبعت: أسرع على الشبكة، والنص يفضل مقروء
  async function shrinkPageImage(file: File, max = 1500, quality = 0.85): Promise<string> {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const i = new Image();
        i.onload = () => resolve(i);
        i.onerror = () => reject(new Error("image-load"));
        i.src = url;
      });
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(img.width * scale));
      c.height = Math.max(1, Math.round(img.height * scale));
      const ctx = c.getContext("2d");
      if (!ctx) throw new Error("no-ctx");
      ctx.drawImage(img, 0, 0, c.width, c.height);
      return c.toDataURL("image/jpeg", quality);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  // صورة من كاميرا الموبايل: مفيش رفع لـR2 خالص — بتتبعت مع الطلب بس
  const handleCameraShot = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error("دي مش صورة — جرّب تصوّر الصفحة تاني");
      return;
    }
    try {
      const preview = await shrinkPageImage(file);
      setAttachedFiles((prev) => [
        ...prev,
        {
          id: Math.random().toString(36).substring(7),
          name: "صفحة من الكتاب",
          type: "image",
          preview,
          size: file.size,
        },
      ]);
      setPageExplain(true);
      toast.success("الصورة جاهزة — ابعتها وأنا أشرحها");
    } catch {
      toast.error("مش قادر أقرا الصورة — جرّب تصوّر تاني");
    }
  };

  const handleMediaSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    for (const file of files) {
      const fileId = Math.random().toString(36).substring(7);
      const displayName = cleanFileName(file.name);

      if (file.size > AI_MAX_FILE_BYTES) {
        toast.error(`"${displayName}" أكبر من ٢٥ ميجا — ارفعه أصغر`);
        continue;
      }

      const key = await uploadAiFile(file, displayName);
      const base = { id: fileId, name: displayName, size: file.size, key };

      if (file.type.startsWith("image/")) {
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === "string") {
            setAttachedFiles((prev) => [
              ...prev,
              { ...base, type: "image", preview: reader.result as string },
            ]);
          }
        };
        reader.readAsDataURL(file);
      } else if (file.type.includes("pdf") || file.name.toLowerCase().endsWith(".pdf")) {
        toast.info(`جاري قراءة صفحات PDF: ${displayName}...`);
        const extracted = await extractPdfText(file);
        setAttachedFiles((prev) => [
          ...prev,
          { ...base, type: "pdf", content: extracted.slice(0, 35000) },
        ]);
        toast.success(`تم استخراج نصوص: ${displayName}`);
      } else if (file.type.startsWith("video/")) {
        toast.info(`جاري فحص الفيديو: ${displayName}...`);
        const video = document.createElement("video");
        video.src = URL.createObjectURL(file);
        video.muted = true;
        video.currentTime = 1;
        video.onseeked = () => {
          const canvas = document.createElement("canvas");
          canvas.width = Math.min(video.videoWidth || 640, 800);
          canvas.height = Math.min(video.videoHeight || 360, 450);
          const ctx = canvas.getContext("2d");
          if (ctx) {
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            const frameData = canvas.toDataURL("image/jpeg", 0.85);
            setAttachedFiles((prev) => [
              ...prev,
              {
                ...base,
                type: "video",
                preview: frameData,
                content: `[فيديو مرفق باسم "${displayName}"، مدته التقريبية ${Math.round(video.duration || 0)} ثانية]`,
              },
            ]);
            toast.success(`تم إرفاق الفيديو: ${displayName}`);
          }
          URL.revokeObjectURL(video.src);
        };
      } else {
        // أي نوع تاني: بنحاول نقراه كنص، ولو مش نص بنرفق الاسم والحجم
        const isTexty =
          file.type.startsWith("text/") ||
          /\.(txt|md|csv|json|ts|tsx|js|jsx|py|html|css|xml|yml|yaml|sql|java|c|cpp|cs|php|dart)$/i.test(
            file.name
          );
        if (isTexty) {
          const reader = new FileReader();
          reader.onload = () => {
            const text = (reader.result as string) || "";
            setAttachedFiles((prev) => [
              ...prev,
              { ...base, type: "file", content: text.slice(0, 20000) },
            ]);
            toast.success(`تم إرفاق الملف: ${displayName}`);
          };
          reader.readAsText(file);
        } else {
          setAttachedFiles((prev) => [
            ...prev,
            {
              ...base,
              type: "file",
              content: `[ملف مرفق باسم "${displayName}"، حجمه ${Math.max(
                1,
                Math.round(file.size / 1024)
              )} كيلوبايت، ونوعه ${file.type || "غير معروف"}]`,
            },
          ]);
          toast.success(`تم إرفاق الملف: ${displayName}`);
        }
      }
    }

    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const toggleListening = () => {
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      toast.error("متصفحك لا يدعم الإملاء الصوتي");
      return;
    }

    try {
      const recognition = new SpeechRecognition();
      recognition.lang = "ar-EG";
      recognition.continuous = false;
      recognition.interimResults = false;

      recognition.onstart = () => {
        setIsListening(true);
        toast.info("🎙️ تحدث وسأكتب كلامك فوراً...");
      };

      recognition.onresult = (event: any) => {
        const transcript = event.results?.[0]?.[0]?.transcript;
        if (transcript) {
          setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
        }
      };

      recognition.onerror = () => setIsListening(false);
      recognition.onend = () => setIsListening(false);

      recognitionRef.current = recognition;
      recognition.start();
    } catch {
      setIsListening(false);
    }
  };

  // تحديث نص رسالة أبو العريف اللي بتتبني دلوقتي
  const updateStreamingMessage = (id: string, text: string) => {
    messagesRef.current = messagesRef.current.map((m) => (m.id === id ? { ...m, text } : m));
    setMessages(messagesRef.current);
  };

  const runTurn = async (text: string, files: FileItem[]) => {
    const prior = messagesRef.current.filter((m) => !m.id.startsWith("welcome"));
    const now = new Date().toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" });

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      sender: "user",
      text: text || "يرجى فحص وشرح المرفقات المرفقة بالتفصيل.",
      attachments: files.length > 0 ? files : undefined,
      time: now,
    };
    const aiId = `a-${Date.now()}`;
    const aiMsg: ChatMessage = { id: aiId, sender: "ai", text: "", time: now };

    messagesRef.current = [...messagesRef.current, userMsg, aiMsg];
    setMessages(messagesRef.current);

    // نحفظ المحادثة والرسالة في الداتابيز قبل ما نبدأ التوليد
    let convId = activeSessionId;
    try {
      if (!convId) {
        const { data: created } = await supabase
          .from("ai_conversations")
          .insert({
            user_id: user!.id,
            title: (text || files[0]?.name || "محادثة جديدة").slice(0, 60),
          })
          .select("id")
          .single();
        convId = created?.id ?? "";
        if (convId) setActiveSessionId(convId);
      }
      if (convId) {
        await supabase.from("ai_messages").insert({
          conversation_id: convId,
          role: "user",
          content: text || "يرجى فحص وشرح المرفقات المرفقة بالتفصيل.",
          attachments: files.map((f) => ({
            id: f.id,
            name: f.name,
            type: f.type,
            key: f.key,
            size: f.size,
          })),
        });
      }
    } catch (e) {
      console.warn("persist user message failed:", e);
    }

    setLoading(true);
    setStreaming(true);
    streamingRef.current = true;

    const ctrl = new AbortController();
    abortRef.current = ctrl;
    let acc = "";
    let lastPaint = 0;

    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token;
      if (!token) throw new Error("no session");

      const res = await fetch("/api/ai-stream", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        signal: ctrl.signal,
        body: JSON.stringify({
          message: text || "يرجى فحص وشرح المرفقات المرفقة بالتفصيل وبشكل منظم.",
          imagesBase64: files.filter((f) => f.preview).map((f) => f.preview as string),
          pageExplain: pageExplain && files.some((f) => f.preview),
          fileAttachments: files
            .filter((f) => f.content)
            .map((f) => ({ name: f.name, type: f.type, content: f.content })),
          history: prior.slice(-6).map((m) => ({
            role: (m.sender === "user" ? "user" : "assistant") as "user" | "assistant",
            content: m.text,
          })),
        }),
      });

      if (!res.ok || !res.body) throw new Error(`stream ${res.status}`);

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let idx: number;
        while ((idx = buffer.indexOf("\n")) >= 0) {
          const line = buffer.slice(0, idx).trim();
          buffer = buffer.slice(idx + 1);
          if (!line.startsWith("data:")) continue;
          try {
            const evt = JSON.parse(line.slice(5).trim());
            if (evt.delta) {
              acc += evt.delta as string;
              const nowMs = Date.now();
              if (nowMs - lastPaint > 40) {
                lastPaint = nowMs;
                updateStreamingMessage(aiId, acc);
              }
            }
          } catch {
            // سطر مش مكتمل
          }
        }
      }

      updateStreamingMessage(aiId, acc.trim() || "…");
    } catch (err) {
      if (ctrl.signal.aborted) {
        updateStreamingMessage(aiId, (acc.trim() || "…") + "\n\n(تم إيقاف الرد)");
      } else {
        console.warn("AI stream failed:", err);
        toast.error("تعذر الاتصال بأبو العريف ✨ حالياً");
        updateStreamingMessage(aiId, acc.trim() || "تعذر توليد الرد، جرّب تاني.");
      }
    } finally {
      setLoading(false);
      setStreaming(false);
      streamingRef.current = false;
      abortRef.current = null;

      if (convId) {
        const finalText = (messagesRef.current.find((m) => m.id === aiId)?.text || "").trim();
        if (finalText) {
          try {
            await supabase.from("ai_messages").insert({
              conversation_id: convId,
              role: "assistant",
              content: finalText,
            });
            await supabase
              .from("ai_conversations")
              .update({ updated_at: new Date().toISOString() })
              .eq("id", convId);
          } catch (e) {
            console.warn("persist assistant message failed:", e);
          }
        }
        void refreshSidebar();
      }

      const [next, ...rest] = queueRef.current;
      if (next) {
        queueRef.current = rest;
        setQueue(rest);
        setTimeout(() => {
          void runTurn(next.text, next.files);
        }, 200);
      }
    }
  };

  const handleSend = () => {
    const textToSend = input.trim();
    if (!textToSend && attachedFiles.length === 0) return;

    const currentAttachments = [...attachedFiles];
    setInput("");
    setAttachedFiles([]);

    if (streamingRef.current) {
      const queued = { id: `q-${Date.now()}`, text: textToSend, files: currentAttachments };
      queueRef.current = [...queueRef.current, queued];
      setQueue(queueRef.current);
      return;
    }

    void runTurn(textToSend, currentAttachments);
  };

  const stopStreaming = () => {
    abortRef.current?.abort();
  };

  const removeQueued = (id: string) => {
    queueRef.current = queueRef.current.filter((q) => q.id !== id);
    setQueue(queueRef.current);
  };

  // فتح المرفق بأي برنامج: بنجيب لينك مؤقت من R2، ولو الملف لسه محلي نستخدم الـ preview
  const openAttachment = async (att: FileItem) => {
    try {
      if (att.key) {
        // بنفتح الملف نفسه (inline) مش تحميل إجباري، عشان يفتح بأي برنامج
        const { url } = await callAiFileUrl({ data: { key: att.key } });
        window.open(url, "_blank", "noopener");
        return;
      }
      if (att.preview) {
        const win = window.open("", "_blank");
        if (win) {
          win.document.write(
            `<title>${att.name}</title><body style="margin:0;background:#111;display:flex;align-items:center;justify-content:center;height:100vh"><img src="${att.preview}" style="max-width:100%;max-height:100%" /></body>`
          );
        }
        return;
      }
      toast.info("الملف ده مش محفوظ — ارفعه تاني لو محتاجه");
    } catch {
      toast.error("تعذّر فتح الملف");
    }
  };

  // شيل مرفق لسه ما اتبعتش: نمسحه من R2 كمان عشان البكت ما يتلوثش
  const removePendingFile = async (att: FileItem) => {
    setAttachedFiles((prev) => prev.filter((x) => x.id !== att.id));
    if (att.key) {
      try {
        await callAiDeleteFile({ data: { key: att.key } });
      } catch {
        console.warn("pending attachment delete failed");
      }
    }
  };

  const deleteAttachment = async (messageId: string, att: FileItem) => {
    setMessages((prev) =>
      prev.map((m) =>
        m.id === messageId
          ? { ...m, attachments: (m.attachments || []).filter((a) => a.id !== att.id) }
          : m
      )
    );
    messagesRef.current = messagesRef.current.map((m) =>
      m.id === messageId
        ? { ...m, attachments: (m.attachments || []).filter((a) => a.id !== att.id) }
        : m
    );
    if (att.key) {
      try {
        await callAiDeleteFile({ data: { key: att.key } });
        toast.success("تم حذف الملف");
      } catch {
        toast.error("تعذّر حذف الملف من التخزين");
      }
    }
  };

  return (
    <AppShell>
      <div className="relative flex h-[calc(100vh-10rem)] max-w-5xl mx-auto overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
        {showHistory && (
          <div
            onClick={() => setShowHistory(false)}
            className="fixed inset-0 z-40 bg-black/40 backdrop-blur-xs md:hidden"
          />
        )}

        <aside
          className={`fixed inset-y-0 right-0 z-50 w-72 bg-card border-l border-border p-4 transition-transform duration-200 md:static md:z-0 md:translate-x-0 ${
            showHistory ? "translate-x-0 shadow-2xl" : "translate-x-full md:translate-x-0"
          }`}
        >
          <div className="flex items-center justify-between pb-3 border-b border-border">
            <h2 className="text-sm font-bold flex items-center gap-2">
              <History className="size-4 text-primary" />
              سجل المحادثات
            </h2>
            <div className="flex items-center gap-1">
              <Button size="icon" variant="ghost" className="size-8" onClick={() => startNewChat()} title="محادثة جديدة">
                <Plus className="size-4" />
              </Button>
              <Button size="icon" variant="ghost" className="size-8 md:hidden" onClick={() => setShowHistory(false)}>
                <X className="size-4" />
              </Button>
            </div>
          </div>

          <div className="mt-3 space-y-1.5 overflow-y-auto max-h-[calc(100%-4rem)]">
            {sessions.length === 0 ? (
              <p className="text-xs text-muted-foreground text-center py-6">لا توجد محادثات سابقة</p>
            ) : (
              sessions.map((s) => (
                <div
                  key={s.id}
                  onClick={() => {
                    void openConversation(s.id);
                  }}
                  className={`group flex items-center justify-between p-2.5 rounded-xl cursor-pointer text-xs transition-colors ${
                    s.id === activeSessionId ? "bg-primary/15 text-primary font-bold" : "hover:bg-muted"
                  }`}
                >
                  <span className="truncate flex-1">{s.title}</span>
                  <button
                    type="button"
                    onClick={(e) => deleteSession(s.id, e)}
                    className="opacity-0 group-hover:opacity-100 p-1 hover:text-destructive transition-opacity"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        </aside>

        <main className="flex-1 flex flex-col h-full bg-background/50 relative min-w-0">
          <header className="h-14 border-b border-border flex items-center justify-between px-3 sm:px-4 bg-card/80 backdrop-blur shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="size-9 rounded-xl bg-primary/15 text-primary flex items-center justify-center shrink-0">
                <Bot className="size-5" />
              </div>
              <div className="min-w-0">
                <h1 className="font-bold text-sm truncate flex items-center gap-1.5">
                  أبو العريف ✨
                  <span className="text-[10px] bg-primary/10 text-primary px-1.5 py-0.5 rounded-full">
                    المساعد الدراسي
                  </span>
                </h1>
                <p className="text-[11px] text-muted-foreground truncate">
                  شرح وحل مسائل وأكواد وتلخيص ملفات
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <Button variant="ghost" size="sm" className="h-8 px-2.5 text-xs md:hidden" onClick={() => setShowHistory(true)}>
                <History className="size-3.5 ml-1" />
                السجل
              </Button>
              <Button variant="outline" size="sm" className="h-8 px-2.5 text-xs" onClick={() => startNewChat()}>
                <Plus className="size-3.5 ml-1" />
                جديد
              </Button>
            </div>
          </header>

          <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-4">
            <ChatErrorBoundary>
            {messages.map((m) => (
              <div
                key={m.id}
                className={`flex gap-3 text-sm ${m.sender === "user" ? "flex-row-reverse" : "flex-row"}`}
              >
                <div
                  className={`size-8 rounded-xl flex items-center justify-center shrink-0 ${
                    m.sender === "user" ? "bg-primary text-primary-foreground" : "bg-primary/15 text-primary"
                  }`}
                >
                  {m.sender === "user" ? <User className="size-4" /> : <Bot className="size-4" />}
                </div>

                <div className="space-y-1.5 max-w-[88%] sm:max-w-[82%]">
                  {m.attachments && m.attachments.length > 0 && (
                    <div className="flex flex-wrap gap-2 mb-1">
                      {m.attachments.map((att) => (
                        <div
                          key={att.id}
                          className="relative rounded-lg overflow-hidden border border-border bg-muted/40 p-1.5 text-xs flex items-center gap-1.5 max-w-xs"
                        >
                          {att.type === "image" && att.preview ? (
                            <button
                              type="button"
                              onClick={() => openAttachment(att)}
                              title="فتح الصورة"
                              className="shrink-0"
                            >
                              <img src={att.preview} alt={att.name} className="size-10 object-cover rounded" />
                            </button>
                          ) : att.type === "pdf" ? (
                            <FileText className="size-5 text-red-500 shrink-0" />
                          ) : att.type === "video" ? (
                            <Video className="size-5 text-blue-500 shrink-0" />
                          ) : (
                            <Paperclip className="size-4 text-muted-foreground shrink-0" />
                          )}
                          <span className="truncate" title={att.name}>
                            {att.name}
                          </span>
                          <button
                            type="button"
                            onClick={() => openAttachment(att)}
                            title="فتح / تحميل"
                            className="text-muted-foreground hover:text-primary shrink-0"
                          >
                            <ExternalLink className="size-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteAttachment(m.id, att)}
                            title="حذف المرفق"
                            className="text-muted-foreground hover:text-destructive shrink-0"
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  <div
                    className={`rounded-2xl p-3.5 shadow-xs ${
                      m.sender === "user"
                        ? "bg-primary text-primary-foreground rounded-tr-xs"
                        : "bg-card border border-border text-foreground rounded-tl-xs"
                    }`}
                  >
                    <FormattedMessageContent text={m.text} />
                  </div>

                  <div className="flex items-center gap-2 px-1">
                    <span className="text-[10px] text-muted-foreground">{m.time}</span>
                    {m.sender !== "user" && m.text.trim().length > 350 && (
                      <button
                        type="button"
                        onClick={() =>
                          exportDocToPdf("شرح من أبو العريف", [{ lines: m.text.split("\n").filter(Boolean) }])
                        }
                        className="flex items-center gap-1 text-[10px] font-bold text-primary"
                        title="حفظ الرد PDF"
                      >
                        <FileDown className="size-3" /> PDF
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}

            </ChatErrorBoundary>

            {loading && !(messages[messages.length - 1]?.sender === "ai" && messages[messages.length - 1]?.text) && (
              <div className="flex gap-3 text-sm">
                <div className="size-8 rounded-xl bg-primary/15 text-primary flex items-center justify-center shrink-0">
                  <Bot className="size-4" />
                </div>
                <div className="bg-card border border-border rounded-2xl px-4 py-3 shadow-xs">
                  <div className="flex items-center gap-3">
                    <span className="flex items-end gap-1" aria-hidden="true">
                      {[0, 1, 2].map((i) => (
                        <span
                          key={i}
                          className="size-1.5 rounded-full bg-primary/60 animate-bounce"
                          style={{ animationDelay: `${i * 160}ms`, animationDuration: "1.2s" }}
                        />
                      ))}
                    </span>
                    <span className="text-xs text-muted-foreground">أبو العريف ✨ بيرتّب أفكاره…</span>
                  </div>
                </div>
              </div>
            )}
            <div ref={endRef} />
          </div>

          <footer className="p-3 sm:p-4 border-t border-border bg-card/80 backdrop-blur">
            {queue.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 mb-2 p-2 bg-amber-500/10 rounded-xl border border-amber-500/30">
                <span className="text-[11px] text-amber-700 dark:text-amber-400 font-medium">
                  في الانتظار ({queue.length}):
                </span>
                {queue.map((q) => (
                  <span
                    key={q.id}
                    className="flex items-center gap-1.5 bg-background px-2 py-1 rounded-lg border text-[11px] shadow-xs max-w-[200px]"
                  >
                    <span className="truncate">{q.text || q.files.map((f) => f.name).join(", ")}</span>
                    <button
                      type="button"
                      onClick={() => removeQueued(q.id)}
                      className="text-muted-foreground hover:text-destructive"
                      title="شيل من الانتظار"
                    >
                      <X className="size-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}

            {attachedFiles.length > 0 && (
              <div className="flex flex-wrap gap-2 mb-2 p-2 bg-muted/60 rounded-xl border border-border/80">
                {attachedFiles.map((f) => (
                  <div key={f.id} className="relative flex items-center gap-1.5 bg-background px-2.5 py-1.5 rounded-lg border text-xs shadow-xs">
                    {f.type === "image" && <span className="text-primary font-bold">🖼️</span>}
                    {f.type === "pdf" && <FileText className="size-3.5 text-red-500" />}
                    {f.type === "video" && <Video className="size-3.5 text-blue-500" />}
                    {f.type === "file" && <Paperclip className="size-3.5 text-muted-foreground" />}
                    <span className="truncate max-w-[140px]" title={f.name}>
                      {f.name}
                    </span>
                    <button
                      type="button"
                      onClick={() => openAttachment(f)}
                      title="فتح / تحميل"
                      className="text-muted-foreground hover:text-primary ml-1"
                    >
                      <ExternalLink className="size-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removePendingFile(f)}
                      className="text-muted-foreground hover:text-destructive ml-0.5"
                      title="شيل المرفق"
                    >
                      <X className="size-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="flex items-end gap-2">
              <input
                type="file"
                ref={fileInputRef}
                multiple
                accept="*/*"
                className="hidden"
                onChange={handleMediaSelect}
              />
              <input
                type="file"
                ref={camInputRef}
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={handleCameraShot}
              />
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="size-10 shrink-0 rounded-xl"
                onClick={() => camInputRef.current?.click()}
                title="صوّر صفحة من كتابك"
              >
                <Camera className="size-4" />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="size-10 shrink-0 rounded-xl"
                onClick={() => fileInputRef.current?.click()}
                title="إرفاق أي ملف"
              >
                <Paperclip className="size-4" />
              </Button>

              <Button
                type="button"
                variant="outline"
                size="icon"
                className={`size-10 shrink-0 rounded-xl ${isListening ? "border-destructive text-destructive" : ""}`}
                onClick={toggleListening}
                title="إملاء صوتي"
              >
                {isListening ? <MicOff className="size-4 animate-pulse" /> : <Mic className="size-4" />}
              </Button>

              <Textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    handleSend();
                  }
                }}
                placeholder="اسأل أبو العريف ✨ عن أي مسألة أو كود أو اطلب تلخيص مرفقاتك..."
                className="min-h-10 max-h-32 resize-none text-xs rounded-xl"
                rows={1}
              />

              {streaming && (
                <Button
                  type="button"
                  onClick={stopStreaming}
                  variant="destructive"
                  className="size-10 shrink-0 rounded-xl"
                  title="إيقاف الرد"
                >
                  <Square className="size-4" />
                </Button>
              )}

              <Button
                type="button"
                onClick={handleSend}
                disabled={!input.trim() && attachedFiles.length === 0}
                className="size-10 shrink-0 rounded-xl"
                title={streaming ? "أضفها للانتظار" : "إرسال"}
              >
                <Send className="size-4" />
              </Button>
            </div>
          </footer>
        </main>
      </div>
    </AppShell>
  );
}
