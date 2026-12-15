"use client";
import { useEffect, useState, type Ref } from "react";
import { Icon, Kbd } from "@/components/ui";
import { faMagnifyingGlass } from "@fortawesome/free-solid-svg-icons";

/** Search box with a magnifier. Keeps its own text and calls `onSearch` 300ms after the user stops typing. */
export function SearchField({ value, onSearch, placeholder, label, inputRef, className = "" }: {
  value: string; onSearch: (v: string) => void; placeholder: string; label: string; inputRef?: Ref<HTMLInputElement>; className?: string;
}) {
  const [text, setText] = useState(value);
  const [seen, setSeen] = useState(value);
  // The URL changed from outside (clear filters, back button): follow it
  if (value !== seen) {
    setSeen(value);
    setText(value);
  }
  useEffect(() => {
    if (text === value) return;
    const t = setTimeout(() => onSearch(text), 300);
    return () => clearTimeout(t);
  }, [text, value, onSearch]);
  return (
    <label className={`flex h-[30px] items-center gap-2 rounded-md border border-slate-200 bg-white pl-[9px] pr-1.5 text-slate-400 focus-within:border-indigo-600 focus-within:ring-2 focus-within:ring-indigo-100 ${className}`}>
      <Icon icon={faMagnifyingGlass} className="text-xs" />
      <input
        ref={inputRef}
        type="search"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Escape") { if (text) setText(""); else e.currentTarget.blur(); } }}
        placeholder={placeholder}
        aria-label={label}
        autoComplete="off"
        className="min-w-0 flex-1 bg-transparent text-sm text-slate-900 outline-none placeholder:text-slate-400 [&::-webkit-search-cancel-button]:hidden"
      />
      {!text && <Kbd className="hidden sm:block">/</Kbd>}
    </label>
  );
}
