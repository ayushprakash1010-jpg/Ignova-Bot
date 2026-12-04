import React, { useState } from "react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  Globe,
  MoreHorizontal,
  ThumbsUp,
  MessageSquare,
  Repeat2,
  Send,
  ImageOff,
  FileText,
  ExternalLink,
} from "lucide-react";
import { IGNOVA_BRAND } from "@ignova/shared-types";

interface LinkedInPostPreviewProps {
  authorName?: string;
  authorTitle?: string;
  authorAvatar?: string;
  content: string;
  imageUrl?: string;
  carouselPdfUrl?: string;
  timestamp?: string;
  connectionDegree?: string;
  showFoldLine?: boolean;
}

function FormattedContent({ text }: { text: string }) {
  const lines = text.split("\n");
  return (
    <>
      {lines.map((line, i) => {
        // Highlight hashtags and multi-word @mentions cleanly
        const parts = line.split(
          /(#[A-Za-z0-9_]+|@[A-Za-z0-9&._-]+(?:\s+[A-Z][A-Za-z0-9&._-]+){0,2})/g,
        );
        return (
          <span key={i}>
            {parts.map((part, j) => {
              if (part.startsWith("#") || part.startsWith("@")) {
                return (
                  <span
                    key={j}
                    className="text-[#0a66c2] font-medium hover:underline cursor-pointer"
                  >
                    {part}
                  </span>
                );
              }
              return <span key={j}>{part}</span>;
            })}
            {i < lines.length - 1 && <br />}
          </span>
        );
      })}
    </>
  );
}

export function LinkedInPostPreview({
  authorName = IGNOVA_BRAND.name,
  authorTitle = `Industrial & Leadership Consulting • ${IGNOVA_BRAND.subTagline}`,
  authorAvatar,
  content,
  imageUrl,
  carouselPdfUrl,
  timestamp = "Just now",
  connectionDegree = "Company",
  showFoldLine = true,
}: LinkedInPostPreviewProps) {
  const [expanded, setExpanded] = useState(false);
  const CHAR_LIMIT = 210;
  const isTruncatable = content.length > CHAR_LIMIT;
  const displayContent =
    !expanded && isTruncatable ? content.slice(0, CHAR_LIMIT) : content;

  const [imageLoading, setImageLoading] = useState(true);
  const [imageError, setImageError] = useState(false);
  const [retryCount, setRetryCount] = useState(0);

  React.useEffect(() => {
    setImageLoading(true);
    setImageError(false);
  }, [imageUrl, retryCount]);

  return (
    <div className="w-full max-w-[548px] font-sans select-none">
      <div className="bg-white rounded-lg border border-[#e0dfdc] shadow-sm overflow-hidden">
        {/* HEADER */}
        <div className="flex items-start justify-between px-4 pt-4 pb-2">
          <div className="flex items-start gap-3">
            <Avatar className="w-[52px] h-[52px] rounded-[4px] shrink-0 border border-[#e0dfdc]">
              {authorAvatar ? (
                <AvatarImage src={authorAvatar} alt={authorName} />
              ) : (
                <AvatarFallback className="rounded-[4px] bg-[#0c1b33] text-white font-black text-xs tracking-tight flex items-center justify-center">
                  <span>ignov</span>
                  <span className="text-[#ea580c]">a</span>
                </AvatarFallback>
              )}
            </Avatar>

            <div className="flex flex-col min-w-0">
              <div className="flex items-center gap-1 flex-wrap">
                <span className="font-semibold text-[14px] text-[#000000e6] hover:text-[#0a66c2] hover:underline cursor-pointer leading-tight">
                  {authorName}
                </span>
                <span className="text-[12px] text-[#00000099] font-normal">
                  • {connectionDegree}
                </span>
                <span className="text-[#0a66c2] font-semibold text-[12px] hover:bg-[#0a66c2]/10 rounded px-1 cursor-pointer leading-tight">
                  + Follow
                </span>
              </div>
              <span className="text-[12px] text-[#00000099] leading-tight mt-[1px] truncate max-w-[300px]">
                {authorTitle}
              </span>
              <div className="flex items-center gap-1 text-[12px] text-[#00000099] mt-[2px]">
                <span>{timestamp}</span>
                <span>•</span>
                <Globe className="w-[12px] h-[12px]" strokeWidth={1.5} />
              </div>
            </div>
          </div>

          <button className="p-1.5 rounded-full hover:bg-[#00000014] text-[#00000099] transition-colors">
            <MoreHorizontal className="w-5 h-5" strokeWidth={1.5} />
          </button>
        </div>

        {/* BODY TEXT */}
        <div className="px-4 pb-2 text-[14px] leading-[1.5] text-[#000000e6] font-normal">
          <FormattedContent text={displayContent} />
          {isTruncatable && (
            <>
              {!expanded && <span className="text-[#00000099]">… </span>}
              <button
                onClick={() => setExpanded((p) => !p)}
                className="text-[#00000099] hover:text-[#000000e6] font-semibold text-[14px] focus:outline-none ml-1"
              >
                {expanded ? "see less" : "...see more"}
              </button>
            </>
          )}
          {showFoldLine && isTruncatable && !expanded && (
            <div className="mt-2 pt-1.5 border-t border-dashed border-orange-300 text-[11px] text-orange-700 font-medium">
              ↑ 210-character mobile fold — make sure this opening hook stops
              the scroll
            </div>
          )}
        </div>

        {/* CAROUSEL PDF ATTACHMENT BANNER */}
        {carouselPdfUrl && (
          <div className="mx-4 mb-2 px-3 py-2 rounded-md bg-[#0c1b33] text-white flex items-center justify-between text-xs">
            <div className="flex items-center gap-2 font-semibold">
              <FileText className="w-4 h-4 text-orange-400" />
              <span>LinkedIn PDF Carousel Deck Attached</span>
            </div>
            <a
              href={carouselPdfUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-orange-300 hover:text-orange-200 underline"
            >
              Open PDF <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        )}

        {/* IMAGE SECTION */}
        {imageUrl ? (
          <div className="w-full border-t border-[#e0dfdc] relative min-h-[300px] bg-[#061124] flex items-center justify-center overflow-hidden">
            {imageLoading && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#061124] text-slate-400 gap-2 p-4 text-center z-10">
                <div className="w-7 h-7 border-2 border-orange-400 border-t-transparent rounded-full animate-spin" />
                <span className="text-xs font-medium text-slate-300">
                  Loading Ignova post visual...
                </span>
              </div>
            )}
            {imageError ? (
              <div className="py-12 flex flex-col items-center justify-center text-slate-400 gap-2 bg-[#061124] w-full z-10">
                <ImageOff className="w-6 h-6 text-slate-500" />
                <span className="text-xs text-slate-400">
                  Visual took longer than expected to load
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setImageError(false);
                    setImageLoading(true);
                    setRetryCount((c) => c + 1);
                  }}
                  className="mt-1 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-xs font-medium text-white rounded-md border border-slate-700 transition-colors"
                >
                  Retry Loading
                </button>
              </div>
            ) : (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                key={retryCount}
                src={
                  retryCount > 0
                    ? `${imageUrl}${imageUrl.includes("?") ? "&" : "?"}_r=${retryCount}`
                    : imageUrl
                }
                alt="Post graphic"
                className={`w-full object-cover max-h-[540px] transition-opacity duration-300 ${
                  imageLoading ? "opacity-0" : "opacity-100"
                }`}
                onLoad={() => {
                  setImageLoading(false);
                  setImageError(false);
                }}
                onError={() => {
                  setImageLoading(false);
                  setImageError(true);
                }}
              />
            )}
          </div>
        ) : (
          <div className="mx-4 mb-3 border border-dashed border-[#c5c3be] rounded-md flex items-center justify-center py-5 gap-2 text-[#00000066] bg-[#f9f9f8]">
            <ImageOff className="w-4 h-4" strokeWidth={1.5} />
            <span className="text-[12px]">No image attached</span>
          </div>
        )}

        {/* SOCIAL COUNTS */}
        <div className="px-4 py-1 flex items-center justify-between border-b border-[#e0dfdc]">
          <div className="flex items-center gap-1 text-[#00000099]">
            <div className="flex items-center">
              <span className="text-[16px] leading-none">👍</span>
              <span className="text-[16px] leading-none -ml-1">💡</span>
              <span className="text-[16px] leading-none -ml-1">👏</span>
            </div>
            <span className="text-[12px] ml-1">184</span>
          </div>
          <div className="flex items-center gap-3 text-[12px] text-[#00000099]">
            <span>14 comments</span>
            <span>6 reposts</span>
          </div>
        </div>

        {/* ACTION BAR */}
        <div className="flex items-center px-1 py-1">
          {[
            { icon: ThumbsUp, label: "Like", rotate: false },
            { icon: MessageSquare, label: "Comment", rotate: false },
            { icon: Repeat2, label: "Repost", rotate: false },
            { icon: Send, label: "Send", rotate: true },
          ].map(({ icon: Icon, label, rotate }) => (
            <button
              key={label}
              className="flex items-center justify-center gap-1.5 py-3 px-2 flex-1 rounded-sm text-[#00000099] hover:text-[#0a66c2] hover:bg-[#00000014] transition-colors"
            >
              <Icon
                className={`w-[18px] h-[18px] ${rotate ? "-rotate-45" : ""}`}
                strokeWidth={1.5}
              />
              <span className="text-[13px] font-semibold hidden sm:inline">
                {label}
              </span>
            </button>
          ))}
        </div>
      </div>

      <p className="text-[11px] text-center text-slate-500 mt-2">
        Feed simulation — preview before publishing
      </p>
    </div>
  );
}
