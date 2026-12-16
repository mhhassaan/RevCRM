"use client";
import { useState } from "react";
import {
  DndContext, DragOverlay, KeyboardSensor, PointerSensor, pointerWithin, rectIntersection, useDraggable, useDroppable, useSensor, useSensors,
  type Announcements, type CollisionDetection, type DragEndEvent, type DragStartEvent, type KeyboardCoordinateGetter,
} from "@dnd-kit/core";
import { Alert, Button, ConfirmDialog, Dot, EmptyState, Icon, Kbd, Loading, Menu, Textarea, useToast } from "@/components/ui";
import { api } from "@/lib/api";
import { initials, isClosedStage, isCloseOverdue, moveCard } from "@/lib/board";
import { errText } from "@/lib/errors";
import { dateOnly, formatDay, formatMoney, plural, STAGE_COLOR, STAGE_LABEL } from "@/lib/format";
import { useApi } from "@/lib/hooks";
import type { BoardCard, BoardColumn, DealBoard, DealStage } from "@/lib/types";
import { faEllipsis, faRotateRight } from "@fortawesome/free-solid-svg-icons";
import { notifyDealsChanged, useOnDealsChanged } from "./dealsEvents";

/** Compact card date: "Feb 28", or "Feb 28 '27" outside the current year, so it fits a narrow column. */
const shortDate = (iso: string) => {
  const d = new Date(iso);
  const md = d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  return d.getFullYear() === new Date().getFullYear() ? md : `${md} '${String(d.getFullYear()).slice(2)}`;
};
/** Relative within a week ("in 3 days"), compact date otherwise. */
const cardDay = (iso: string) => {
  const rel = formatDay(iso);
  return /day|Today|Tomorrow|Yesterday/.test(rel) ? rel : shortDate(iso);
};

const STAGES = Object.keys(STAGE_LABEL) as DealStage[];

/** Pointer: the column under the cursor. Keyboard (no pointer): the column the dragged card overlaps most. */
const collision: CollisionDetection = (args) => {
  const hits = pointerWithin(args);
  return hits.length > 0 ? hits : rectIntersection(args);
};

/**
 * Keyboard dragging: Left / Right jump to the neighbouring column (the default 25px steps would take
 * ~10 key presses per column). Up / Down keep dnd-kit's default small steps.
 */
const columnKeyboardCoordinates: KeyboardCoordinateGetter = (event, { context: { collisionRect, droppableRects, droppableContainers }, currentCoordinates }) => {
  if (event.code !== "ArrowRight" && event.code !== "ArrowLeft") return undefined;
  event.preventDefault();
  if (!collisionRect) return undefined;
  const columns = droppableContainers
    .getEnabled()
    .map((c) => droppableRects.get(c.id))
    .filter((r): r is NonNullable<typeof r> => !!r)
    .sort((a, b) => a.left - b.left);
  const centre = collisionRect.left + collisionRect.width / 2;
  const current = columns.findIndex((r) => centre >= r.left && centre <= r.left + r.width);
  const target = columns[current + (event.code === "ArrowRight" ? 1 : -1)];
  if (!target) return currentCoordinates;
  return { x: target.left + (target.width - collisionRect.width) / 2, y: target.top + 56 };
};

interface Props {
  search: string;
  ownerId: string | undefined;
  /** The deal open in the detail pane (highlighted). */
  selectedId?: string;
  onOpen: (id: string) => void;
}

interface PendingClose {
  card: BoardCard;
  to: DealStage;
}

export function DealsBoard({ search, ownerId, selectedId, onOpen }: Props) {
  const toast = useToast();
  const board = useApi<DealBoard>("/deals/board", { search, ownerId });
  useOnDealsChanged(board.reload);

  // Local copy of the columns so a drop can move the card at once (optimistic) and be rolled back.
  // It is re-synced whenever a new response arrives ("derive state from props" pattern).
  const [columns, setColumns] = useState<BoardColumn[] | null>(null);
  const [seen, setSeen] = useState<DealBoard | null>(null);
  const [saving, setSaving] = useState<Set<string>>(new Set());
  if (board.data !== seen) {
    setSeen(board.data);
    // While a move is being saved keep the optimistic state; a reload follows every successful save
    if (saving.size === 0) setColumns(board.data?.columns ?? null);
  }

  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState<BoardCard | null>(null);
  const [pending, setPending] = useState<PendingClose | null>(null);
  const [note, setNote] = useState("");
  const [focusId, setFocusId] = useState<string | null>(null); // roving tabindex: one card is in the tab order

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), // a plain click still opens the deal
    // Space picks a card up and drops it; Enter is kept for "open"
    useSensor(KeyboardSensor, { coordinateGetter: columnKeyboardCoordinates, keyboardCodes: { start: ["Space"], cancel: ["Escape"], end: ["Space"] } }),
  );

  const cards = columns?.flatMap((c) => c.deals) ?? [];
  const findCard = (id: string | number) => cards.find((d) => d.id === id);

  /** Save through the EXISTING stage endpoint (history row, closedAt, note: all one transaction on the API). */
  async function saveMove(card: BoardCard, to: DealStage, noteText?: string) {
    if (!columns) return;
    const snapshot = columns;
    setError(null);
    setColumns(moveCard(columns, card.id, to));
    setSaving((s) => new Set(s).add(card.id));
    try {
      await api(`/deals/${card.id}/stage`, { method: "PATCH", body: { stage: to, note: noteText?.trim() || undefined } });
      toast(`${card.title} moved to ${STAGE_LABEL[to]}`);
      board.reload(); // exact totals / closedAt / ordering from the server
      notifyDealsChanged(); // the open detail pane (stage history) refreshes too
    } catch (e) {
      setColumns(snapshot); // roll back
      setError(`Could not move "${card.title}" to ${STAGE_LABEL[to]}: ${errText(e)}`);
    } finally {
      setSaving((s) => {
        const next = new Set(s);
        next.delete(card.id);
        return next;
      });
    }
  }

  /** Entry point for drag & drop, Shift+arrows and the card menu. Won / Lost ask for confirmation first. */
  function requestMove(card: BoardCard, to: DealStage) {
    if (card.stage === to || saving.has(card.id)) return;
    if (isClosedStage(to)) {
      setNote("");
      setPending({ card, to });
    } else {
      void saveMove(card, to);
    }
  }

  function onDragEnd(e: DragEndEvent) {
    setDragging(null);
    const card = findCard(e.active.id);
    if (card && e.over) requestMove(card, e.over.id as DealStage);
  }

  /** Arrow keys move focus between cards (Up / Down in a column, Left / Right to the neighbouring column). */
  function focusNeighbour(card: BoardCard, key: string) {
    if (!columns) return;
    const ci = columns.findIndex((c) => c.stage === card.stage);
    const col = columns[ci];
    const i = col.deals.findIndex((d) => d.id === card.id);
    let next: BoardCard | undefined;
    if (key === "ArrowDown") next = col.deals[i + 1];
    else if (key === "ArrowUp") next = col.deals[i - 1];
    else {
      const dir = key === "ArrowRight" ? 1 : -1;
      for (let c = ci + dir; c >= 0 && c < columns.length && !next; c += dir) next = columns[c].deals[Math.min(i, columns[c].deals.length - 1)];
    }
    if (!next) return;
    setFocusId(next.id);
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-card="${next!.id}"]`)?.focus());
  }

  function onCardKey(e: React.KeyboardEvent, card: BoardCard) {
    if (dragging || e.target !== e.currentTarget) return;
    if (e.key === "Enter") { e.preventDefault(); onOpen(card.id); return; }
    if (!e.key.startsWith("Arrow")) return;
    e.preventDefault();
    if (e.shiftKey && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
      const to = STAGES[STAGES.indexOf(card.stage) + (e.key === "ArrowRight" ? 1 : -1)];
      if (to) requestMove(card, to);
    } else if (!e.shiftKey) focusNeighbour(card, e.key);
  }

  const announcements: Announcements = {
    onDragStart: ({ active }) => `Picked up deal ${findCard(active.id)?.title ?? ""}. Use the left and right arrow keys to choose a stage, space to drop, escape to cancel.`,
    onDragOver: ({ active, over }) => (over ? `Deal ${findCard(active.id)?.title ?? ""} is over ${STAGE_LABEL[over.id as DealStage]}.` : undefined),
    onDragEnd: ({ active, over }) => {
      const card = findCard(active.id);
      if (!over || !card) return `Deal ${card?.title ?? ""} was dropped outside a stage and not moved.`;
      return over.id === card.stage ? `Deal ${card.title} stays in ${STAGE_LABEL[card.stage]}.` : `Deal ${card.title} dropped on ${STAGE_LABEL[over.id as DealStage]}.`;
    },
    onDragCancel: ({ active }) => `Move cancelled. Deal ${findCard(active.id)?.title ?? ""} was not moved.`,
  };

  if (board.error && !columns) {
    return (
      <div className="space-y-3 p-4">
        <Alert>{board.error}</Alert>
        <Button variant="secondary" size="sm" icon={faRotateRight} onClick={board.reload}>Retry</Button>
      </div>
    );
  }
  if (!columns) return <Loading label="Loading board..." />;

  const total = columns.reduce((n, c) => n + c.count, 0);
  const open = columns.filter((c) => !isClosedStage(c.stage));
  const openCount = open.reduce((n, c) => n + c.count, 0);
  const openValue = open.reduce((n, c) => n + c.totalValue, 0);
  const filtered = !!(search || ownerId);
  const firstId = cards[0]?.id;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 pt-2.5 text-xs text-slate-500">
        <span>{plural(openCount, "open deal")}, {formatMoney(openValue)} in pipeline</span>
        <span className="flex-1" />
        <span className="hidden items-center gap-1 xl:inline-flex"><Kbd>Arrows</Kbd> focus card</span>
        <span className="hidden items-center gap-1 xl:inline-flex"><Kbd>Shift</Kbd><Kbd>Left</Kbd><Kbd>Right</Kbd> move card</span>
        <span className="hidden items-center gap-1 xl:inline-flex"><Kbd>Enter</Kbd> open</span>
      </div>
      {board.error && <div className="px-4 pt-2"><Alert>{board.error}</Alert></div>}
      {error && <div className="px-4 pt-2"><Alert>{error}</Alert></div>}
      {total === 0 && (
        <EmptyState
          title={filtered ? "No deals match these filters" : "No deals on the board yet"}
          hint={filtered ? "Try clearing the search or owner filter." : "Create a deal from a lead and it will appear in New opportunity."}
        />
      )}
      <DndContext
        sensors={sensors}
        collisionDetection={collision}
        accessibility={{
          announcements,
          screenReaderInstructions: {
            draggable: "To pick up a deal, press space. Use the left and right arrow keys to move between stages, space to drop, escape to cancel. Shift with left or right also moves a focused card, and the card menu has a Move to list.",
          },
        }}
        onDragStart={(e: DragStartEvent) => setDragging(findCard(e.active.id) ?? null)}
        onDragEnd={onDragEnd}
        onDragCancel={() => setDragging(null)}
      >
        <div className={`grid min-h-0 flex-1 auto-cols-[minmax(176px,1fr)] grid-flow-col gap-2.5 overflow-x-auto px-4 pb-4 pt-2.5 ${board.loading ? "opacity-70" : ""}`}>
          {columns.map((col) => (
            <Column key={col.stage} column={col}>
              {col.deals.map((d) => (
                <DealCard
                  key={d.id}
                  card={d}
                  selected={d.id === selectedId}
                  saving={saving.has(d.id)}
                  tabbable={(focusId ?? firstId) === d.id}
                  onFocus={() => setFocusId(d.id)}
                  onOpen={() => onOpen(d.id)}
                  onKey={(e) => onCardKey(e, d)}
                  onMove={(to) => requestMove(d, to)}
                />
              ))}
            </Column>
          ))}
        </div>
        <DragOverlay dropAnimation={null}>{dragging && <CardBody card={dragging} overlay />}</DragOverlay>
      </DndContext>

      <ConfirmDialog
        open={!!pending}
        title={pending ? `Mark deal as ${STAGE_LABEL[pending.to].toLowerCase()}?` : "Change stage"}
        message={pending ? `${pending.card.title} (${formatMoney(pending.card.value)}) will move from ${STAGE_LABEL[pending.card.stage]} to ${STAGE_LABEL[pending.to]}.` : ""}
        confirmLabel={pending ? `Mark as ${STAGE_LABEL[pending.to].toLowerCase()}` : "Change stage"}
        danger={pending?.to === "LOST"}
        onConfirm={() => {
          if (!pending) return;
          const { card, to } = pending;
          setPending(null);
          void saveMove(card, to, note);
        }}
        onCancel={() => setPending(null)}
        extra={<Textarea label="Note (optional)" value={note} maxLength={5000} onChange={(e) => setNote(e.target.value)} />}
      />
    </div>
  );
}

function Column({ column, children }: { column: BoardColumn; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: column.stage });
  const hidden = column.count - column.deals.length;
  return (
    <section
      ref={setNodeRef}
      aria-label={`${STAGE_LABEL[column.stage]} (${column.count})`}
      className={`flex min-h-0 flex-col rounded-lg border ${isOver ? "border-indigo-200 bg-indigo-50" : "border-transparent bg-slate-100"}`}
    >
      <header className="flex flex-col gap-px px-2.5 pb-1.5 pt-2.5">
        <h2 className="flex items-center gap-[7px] text-sm font-semibold text-slate-900">
          <Dot color={STAGE_COLOR[column.stage]} />
          {STAGE_LABEL[column.stage]}
          <span className="ml-auto font-medium text-slate-500">{column.count}</span>
        </h2>
        <p className="pl-[15px] text-xs text-slate-500">{formatMoney(column.totalValue)}{isClosedStage(column.stage) && ", last 90 days"}</p>
      </header>
      <div className="flex min-h-10 flex-1 flex-col gap-1.5 overflow-y-auto px-1.5 pb-2 pt-0.5">
        {children}
        {column.deals.length === 0 && <p className="py-3 text-center text-xs text-slate-400">No deals</p>}
        {hidden > 0 && <p className="py-1 text-center text-xs text-slate-500">Showing {column.deals.length} of {column.count}</p>}
      </div>
    </section>
  );
}

interface CardProps {
  card: BoardCard;
  selected: boolean;
  saving: boolean;
  tabbable: boolean;
  onFocus: () => void;
  onOpen: () => void;
  onKey: (e: React.KeyboardEvent) => void;
  onMove: (to: DealStage) => void;
}

function DealCard({ card, selected, saving, tabbable, onFocus, onOpen, onKey, onMove }: CardProps) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: card.id, disabled: saving });
  const stop = { onPointerDown: (e: React.SyntheticEvent) => e.stopPropagation(), onKeyDown: (e: React.SyntheticEvent) => e.stopPropagation(), onClick: (e: React.SyntheticEvent) => e.stopPropagation() };
  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      data-card={card.id}
      tabIndex={tabbable ? 0 : -1}
      aria-label={`${card.title}, ${formatMoney(card.value)}, ${STAGE_LABEL[card.stage]}`}
      aria-current={selected || undefined}
      onFocus={onFocus}
      onClick={onOpen}
      onKeyDown={(e) => {
        listeners?.onKeyDown?.(e);
        onKey(e);
      }}
      className={`group relative cursor-grab touch-none select-none rounded-md border bg-white outline-none transition-[border-color,box-shadow] duration-100 focus-visible:ring-2 focus-visible:ring-indigo-500 active:cursor-grabbing ${
        selected ? "border-indigo-300 ring-2 ring-indigo-100" : "border-slate-200 hover:border-slate-300"
      } ${isDragging ? "opacity-35" : ""} ${saving ? "opacity-70" : ""}`}
    >
      <CardBody
        card={card}
        saving={saving}
        menu={
          <span {...stop} className="absolute right-1 top-1 opacity-0 transition-opacity duration-100 focus-within:opacity-100 group-hover:opacity-100">
            <Menu
              align="right"
              trigger={
                <button type="button" aria-label={`Move ${card.title} to another stage`} disabled={saving} className="press grid size-5 place-items-center rounded text-slate-500 hover:bg-slate-100">
                  <Icon icon={faEllipsis} />
                </button>
              }
              header={<span className="text-xs text-slate-500">Move to</span>}
              items={STAGES.filter((s) => s !== card.stage).map((s) => ({
                label: <span className="flex items-center gap-2"><Dot color={STAGE_COLOR[s]} />{STAGE_LABEL[s]}</span>,
                onSelect: () => onMove(s),
              }))}
            />
          </span>
        }
      />
    </div>
  );
}

function CardBody({ card, overlay, saving, menu }: { card: BoardCard; overlay?: boolean; saving?: boolean; menu?: React.ReactNode }) {
  const overdue = isCloseOverdue(card.stage, card.expectedCloseDate);
  const closed = isClosedStage(card.stage);
  return (
    <article
      className={`rounded-md px-[9px] py-2 text-sm ${overlay ? "scale-[1.02] cursor-grabbing border border-slate-200 bg-white shadow-[0_8px_20px_rgba(15,23,42,0.18)]" : ""}`}
      aria-busy={saving}
    >
      <p className="line-clamp-2 pr-4 font-medium leading-[1.3] text-slate-900">{card.title}</p>
      <p className="mt-px truncate text-xs text-slate-500">{card.company?.name ?? card.lead.name}</p>
      <div className="mt-[7px] flex items-center gap-2">
        <span className="font-semibold text-slate-900">{formatMoney(card.value)}</span>
        <span className={`min-w-0 flex-1 truncate text-[11.5px] ${overdue ? "text-warn" : "text-slate-500"}`}>
          {closed && card.closedAt ? shortDate(card.closedAt) : card.expectedCloseDate ? cardDay(dateOnly(card.expectedCloseDate)) : ""}
        </span>
        <span title={card.owner.name} aria-label={`Owner ${card.owner.name}`} className="grid size-5 shrink-0 place-items-center rounded-full bg-slate-200 text-[9px] font-semibold text-slate-700">
          {initials(card.owner.name)}
        </span>
      </div>
      {menu}
    </article>
  );
}
