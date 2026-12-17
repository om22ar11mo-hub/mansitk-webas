import { createFileRoute } from "@tanstack/react-router";
import { useState, useRef, useEffect } from "react";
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
} from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { askAiAssistant } from "@/lib/ai.functions";
import { useAuth } from "@/hooks/use-auth";

export const Route = createFileRoute("/_authenticated/ai")({
  head: () => ({
    meta: [
      { title: "المساعد الذكي «أبو العُريف» | منصتك" },
      { name: "description", content: "رفيقك الدراسي لشرح الدروس والمسائل والأكواد وتلخيص الملفات." },
    ],
  }),
  component: AiChatPage,
});

interface FileItem {
  id: string;
  name: string;
  type: "image" | "pdf" | "video";
  preview?: string;
  content?: string;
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

const STORAGE_KEY = "mansitk_ai_chat_sessions_v6";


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

  for (const rawLine of text.split("\n")) {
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

/** تنسيق بسيط داخل السطر: **عريض** و `كود`. */
function renderInline(text: string) {
  const pieces = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).filter(Boolean);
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
  const { profile } = useAuth();
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string>("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [attachedFiles, setAttachedFiles] = useState<FileItem[]>([]);
  const [isListening, setIsListening] = useState(false);
  const [loading, setLoading] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<any>(null);

  const callAi = useServerFn(askAiAssistant);

  const getPersonalizedWelcome = (name?: string) => {
    const studentName = name?.trim() ? `يا ${name.trim()}` : "";
    return `أهلاً ${studentName}، أنا رفيقك «أبو العُريف».\nتستطيع أن تسألني عن أي سؤال أو مسألة في الرياضيات، الفيزياء، الكيمياء، أو البرمجة. كما يمكنك رفع أي صورة، ملف PDF، أو فيديو وسألخصه لك وأشرحه معك خطوة بخطوة وحلله لك.`;
  };

  const startNewChat = (customName?: string) => {
    const newId = Date.now().toString();
    const effectiveName = customName || profile?.name;
    const welcomeMsg: ChatMessage = {
      id: "welcome-" + newId,
      sender: "ai",
      text: getPersonalizedWelcome(effectiveName),
      time: new Date().toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" }),
    };

    const newSession: ChatSession = {
      id: newId,
      title: "محادثة جديدة",
      date: new Date().toLocaleDateString("ar-EG"),
      messages: [welcomeMsg],
    };

    setSessions((prev) => [newSession, ...prev]);
    setActiveSessionId(newId);
    setMessages([welcomeMsg]);
    setShowHistory(false);
  };

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed: ChatSession[] = JSON.parse(saved);
        if (parsed.length > 0) {
          setSessions(parsed);
          setActiveSessionId(parsed[0].id);
          setMessages(parsed[0].messages);
          return;
        }
      }
    } catch (e) {
      console.error(e);
    }
    startNewChat();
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
    if (!activeSessionId || messages.length === 0) return;
    setSessions((prev) => {
      const updated = prev.map((s) => {
        if (s.id === activeSessionId) {
          const firstUserMsg = messages.find((m) => m.sender === "user");
          const title = firstUserMsg ? firstUserMsg.text.slice(0, 30) : s.title;
          return { ...s, title, messages };
        }
        return s;
      });
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
      } catch {}
      return updated;
    });
  }, [messages, activeSessionId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  const deleteSession = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const filtered = sessions.filter((s) => s.id !== id);
    setSessions(filtered);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(filtered));
    } catch {}
    if (activeSessionId === id) {
      if (filtered.length > 0) {
        setActiveSessionId(filtered[0].id);
        setMessages(filtered[0].messages);
      } else {
        startNewChat();
      }
    }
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

  const handleMediaSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    for (const file of files) {
      const fileId = Math.random().toString(36).substring(7);

      if (file.type.startsWith("image/")) {
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === "string") {
            setAttachedFiles((prev) => [
              ...prev,
              { id: fileId, name: file.name, type: "image", preview: reader.result as string },
            ]);
          }
        };
        reader.readAsDataURL(file);
      } else if (file.type.includes("pdf") || file.name.endsWith(".pdf")) {
        toast.info(`جاري قراءة صفحات PDF: ${file.name}...`);
        const extracted = await extractPdfText(file);
        setAttachedFiles((prev) => [
          ...prev,
          {
            id: fileId,
            name: file.name,
            type: "pdf",
            content: extracted.slice(0, 35000),
          },
        ]);
        toast.success(`تم استخراج نصوص: ${file.name}`);
      } else if (file.type.startsWith("video/")) {
        toast.info(`جاري فحص الفيديو: ${file.name}...`);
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
                id: fileId,
                name: file.name,
                type: "video",
                preview: frameData,
                content: `[فيديو مرفق باسم "${file.name}"، مدته التقريبية ${Math.round(video.duration || 0)} ثانية]`,
              },
            ]);
            toast.success(`تم إرفاق الفيديو: ${file.name}`);
          }
          URL.revokeObjectURL(video.src);
        };
      } else {
        const reader = new FileReader();
        reader.onload = () => {
          const text = (reader.result as string) || "";
          setAttachedFiles((prev) => [
            ...prev,
            { id: fileId, name: file.name, type: "pdf", content: text.slice(0, 20000) },
          ]);
          toast.success(`تم إرفاق الملف: ${file.name}`);
        };
        reader.readAsText(file);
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

  const handleSend = async () => {
    const textToSend = input.trim();
    if (!textToSend && attachedFiles.length === 0) return;

    const currentAttachments = [...attachedFiles];
    const userMsg: ChatMessage = {
      id: Date.now().toString(),
      sender: "user",
      text: textToSend || "يرجى فحص وشرح المرفقات المرفقة بالتفصيل.",
      attachments: currentAttachments.length > 0 ? currentAttachments : undefined,
      time: new Date().toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" }),
    };

    const nextMessages = [...messages, userMsg];
    setMessages(nextMessages);
    setInput("");
    setAttachedFiles([]);
    setLoading(true);

    try {
      const historyPayload = nextMessages
        .filter((m) => !m.id.startsWith("welcome"))
        .slice(-6)
        .map((m) => ({
          role: (m.sender === "user" ? "user" : "assistant") as "user" | "assistant",
          content: m.text,
        }));

      const imagesPayload = currentAttachments
        .filter((a) => a.preview)
        .map((a) => a.preview as string);

      const filesPayload = currentAttachments
        .filter((a) => a.content)
        .map((a) => ({
          name: a.name,
          type: a.type,
          content: a.content,
        }));

      const res = await callAi({
        data: {
          message: textToSend || "يرجى فحص وشرح المرفقات المرفقة بالتفصيل وبشكل منظم.",
          imagesBase64: imagesPayload,
          fileAttachments: filesPayload,
          history: historyPayload,
        },
      });

      const aiMsg: ChatMessage = {
        id: (Date.now() + 1).toString(),
        sender: "ai",
        text: res.reply,
        time: new Date().toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" }),
      };
      setMessages([...nextMessages, aiMsg]);
    } catch {
      toast.error("تعذر الاتصال بالمساعد الذكي حالياً");
    } finally {
      setLoading(false);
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
                    setActiveSessionId(s.id);
                    setMessages(s.messages);
                    setShowHistory(false);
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
                  أبو العُريف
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
                        <div key={att.id} className="relative rounded-lg overflow-hidden border border-border bg-muted/40 p-1.5 text-xs flex items-center gap-1.5 max-w-xs">
                          {att.type === "image" && att.preview && (
                            <img src={att.preview} alt={att.name} className="size-10 object-cover rounded" />
                          )}
                          {att.type === "pdf" && <FileText className="size-5 text-red-500 shrink-0" />}
                          {att.type === "video" && <Video className="size-5 text-blue-500 shrink-0" />}
                          <span className="truncate">{att.name}</span>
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

                  <span className="text-[10px] text-muted-foreground block px-1">
                    {m.time}
                  </span>
                </div>
              </div>
            ))}

            {loading && (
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
                    <span className="text-xs text-muted-foreground">أبو العُريف بيرتّب أفكاره…</span>
                  </div>
                </div>
              </div>
            )}
            <div ref={endRef} />
          </div>

          <footer className="p-3 sm:p-4 border-t border-border bg-card/80 backdrop-blur">
            {attachedFiles.length > 0 && (
              <div className="flex flex-wrap gap-2 mb-2 p-2 bg-muted/60 rounded-xl border border-border/80">
                {attachedFiles.map((f) => (
                  <div key={f.id} className="relative flex items-center gap-1.5 bg-background px-2.5 py-1.5 rounded-lg border text-xs shadow-xs">
                    {f.type === "image" && <span className="text-primary font-bold">🖼️</span>}
                    {f.type === "pdf" && <FileText className="size-3.5 text-red-500" />}
                    {f.type === "video" && <Video className="size-3.5 text-blue-500" />}
                    <span className="truncate max-w-[140px]">{f.name}</span>
                    <button
                      type="button"
                      onClick={() => setAttachedFiles((prev) => prev.filter((x) => x.id !== f.id))}
                      className="text-muted-foreground hover:text-destructive ml-1"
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
                accept="image/*,.pdf,video/*,text/*"
                className="hidden"
                onChange={handleMediaSelect}
              />
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="size-10 shrink-0 rounded-xl"
                onClick={() => fileInputRef.current?.click()}
                title="إرفاق صور أو PDF أو فيديو"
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
                placeholder="اسأل أبو العُريف عن أي مسألة أو كود أو اطلب تلخيص مرفقاتك..."
                className="min-h-10 max-h-32 resize-none text-xs rounded-xl"
                rows={1}
              />

              <Button
                type="button"
                onClick={handleSend}
                disabled={loading || (!input.trim() && attachedFiles.length === 0)}
                className="size-10 shrink-0 rounded-xl"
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
