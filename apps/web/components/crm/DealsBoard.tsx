"use client";
import Link from "next/link";
import { useState } from "react";
import {
  DndContext, DragOverlay, KeyboardSensor, PointerSensor, pointerWithin, rectIntersection, useDraggable, useDroppable, useSensor, useSensors,
  type Announcements, type CollisionDetection, type DragEndEvent, type DragStartEvent, type KeyboardCoordinateGetter,
} from "@dnd-kit/core";
import { Alert, Button, ConfirmDialog, EmptyState, Icon, Loading, Select, Textarea } from "@/components/ui";
import { api } from "@/lib/api";
import { initials, isClosedStage, isCloseOverdue, moveCard } from "@/lib/board";
import { errText } from "@/lib/errors";
import { formatDate, formatMoney, STAGE_LABEL, toOptions } from "@/lib/format";
import { useApi } from "@/lib/hooks";
import type { BoardCard, BoardColumn, DealBoard, DealStage } from "@/lib/types";
import { faArrowRight, faCalendarDay, faGripVertical, faHandshake, faRotateRight } from "@fortawesome/free-solid-svg-icons";

const STAGE_OPTIONS = toOptions(STAGE_LABEL);

/** Coloured top edge per column: neutral for open stages, green for Won, red for Lost. */
const COLUMN_ACCENT: Record<DealStage, string> = {
  NEW_OPPORTUNITY: "border-t-slate-400", IN_DISCUSSION: "border-t-blue-400", PROPOSAL: "border-t-indigo-400",
  NEGOTIATION: "border-t-purple-400", WON: "border-t-green-500", LOST: "border-t-red-500",
};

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
}

interface PendingClose {
  card: BoardCard;
  to: DealStage;
}

export function DealsBoard({ search, ownerId }: Props) {
  const board = useApi<DealBoard>("/deals/board", { search, ownerId });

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

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), // a plain click still opens links
    useSensor(KeyboardSensor, { coordinateGetter: columnKeyboardCoordinates }),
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
      board.reload(); // exact totals / closedAt / ordering from the server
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

  /** Entry point for drag & drop and the "Move to..." select. Won / Lost ask for confirmation first. */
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
      <div className="space-y-3">
        <Alert>{board.error}</Alert>
        <Button variant="secondary" size="sm" icon={faRotateRight} onClick={board.reload}>Retry</Button>
      </div>
    );
  }
  if (!columns) return <Loading label="Loading board..." />;

  const total = columns.reduce((n, c) => n + c.count, 0);
  const filtered = !!(search || ownerId);

  return (
    <div className="space-y-3">
      {board.error && <Alert>{board.error}</Alert>}
      {error && <Alert>{error}</Alert>}
      {total === 0 && (
        <EmptyState
          icon={faHandshake}
          title={filtered ? "No deals match your filters" : "No deals on the board yet"}
          hint={filtered ? "Try clearing the search or owner filter." : "Create a deal from a lead and it will appear in New opportunity."}
        />
      )}
      <DndContext
        sensors={sensors}
        collisionDetection={collision}
        accessibility={{
          announcements,
          screenReaderInstructions: {
            draggable: "To pick up a deal, press space or enter on its drag handle. Use the left and right arrow keys to move between stages, space to drop, escape to cancel. Alternatively use the Move to select on the card.",
          },
        }}
        onDragStart={(e: DragStartEvent) => setDragging(findCard(e.active.id) ?? null)}
        onDragEnd={onDragEnd}
        onDragCancel={() => setDragging(null)}
      >
        <div className={`flex gap-3 overflow-x-auto pb-3 ${board.loading ? "opacity-70 transition-opacity" : ""}`}>
          {columns.map((col) => (
            <Column key={col.stage} column={col}>
              {col.deals.map((d) => (
                <DealCard key={d.id} card={d} saving={saving.has(d.id)} onMove={(to) => requestMove(d, to)} />
              ))}
            </Column>
          ))}
        </div>
        <DragOverlay dropAnimation={null}>{dragging && <CardBody card={dragging} overlay />}</DragOverlay>
      </DndContext>

      <ConfirmDialog
        open={!!pending}
        title="Change stage"
        message={pending ? `Move "${pending.card.title}" from ${STAGE_LABEL[pending.card.stage]} to ${STAGE_LABEL[pending.to]}?` : ""}
        confirmLabel="Change stage"
        confirmIcon={faArrowRight}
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
  const closed = isClosedStage(column.stage);
  const hidden = column.count - column.deals.length;
  return (
    <section
      aria-label={`${STAGE_LABEL[column.stage]} (${column.count})`}
      className={`flex w-[260px] shrink-0 flex-col rounded-lg border border-t-4 border-slate-200 bg-slate-50 ${COLUMN_ACCENT[column.stage]} ${isOver ? "bg-indigo-50 ring-2 ring-indigo-300" : ""}`}
    >
      <header className="px-3 pb-2 pt-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900">{STAGE_LABEL[column.stage]}</h2>
          <span className="rounded-full bg-white px-2 py-0.5 text-xs font-medium text-slate-600 ring-1 ring-slate-200">{column.count}</span>
        </div>
        <p className="mt-0.5 text-sm font-medium text-slate-700">{formatMoney(column.totalValue)}</p>
        {closed && <p className="text-xs text-slate-500">Closed in the last 90 days</p>}
      </header>
      <div ref={setNodeRef} className="flex min-h-24 max-h-[60vh] flex-1 flex-col gap-2 overflow-y-auto px-2 pb-2">
        {children}
        {column.deals.length === 0 && <p className="py-4 text-center text-xs text-slate-400">No deals</p>}
        {hidden > 0 && <p className="py-1 text-center text-xs text-slate-500">Showing {column.deals.length} of {column.count}</p>}
      </div>
    </section>
  );
}

function DealCard({ card, saving, onMove }: { card: BoardCard; saving: boolean; onMove: (to: DealStage) => void }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, isDragging } = useDraggable({ id: card.id, disabled: saving });
  return (
    <div
      ref={setNodeRef}
      // Mouse / touch / pen drag from anywhere on the card, except the "Move to" select
      onPointerDown={(e) => {
        if ((e.target as HTMLElement).closest("select")) return;
        listeners?.onPointerDown?.(e);
      }}
      className={`${isDragging ? "opacity-40" : ""} ${saving ? "opacity-70" : ""}`}
    >
      <CardBody
        card={card}
        saving={saving}
        handle={
          // Keyboard users pick the card up from the handle (Space / Enter); dnd-kit requires the activator to have focus
          <button
            ref={setActivatorNodeRef}
            type="button"
            {...attributes}
            onKeyDown={listeners?.onKeyDown as React.KeyboardEventHandler<HTMLButtonElement> | undefined}
            aria-label={`Drag deal ${card.title}`}
            className="-ml-1 shrink-0 cursor-grab rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 active:cursor-grabbing"
          >
            <Icon icon={faGripVertical} />
          </button>
        }
        moveSelect={
          <Select
            aria-label={`Move ${card.title} to stage`}
            value=""
            disabled={saving}
            onChange={(e) => e.target.value && onMove(e.target.value as DealStage)}
            options={[{ value: "", label: "Move to…" }, ...STAGE_OPTIONS.filter((o) => o.value !== card.stage)]}
            className="!py-1 text-xs"
          />
        }
      />
    </div>
  );
}

function CardBody({ card, overlay, saving, handle, moveSelect }: {
  card: BoardCard; overlay?: boolean; saving?: boolean; handle?: React.ReactNode; moveSelect?: React.ReactNode;
}) {
  const overdue = isCloseOverdue(card.stage, card.expectedCloseDate);
  return (
    <article className={`rounded-md border border-slate-200 bg-white p-3 text-sm shadow-sm ${overlay ? "rotate-1 cursor-grabbing shadow-lg ring-2 ring-indigo-300" : ""}`} aria-busy={saving}>
      <div className="flex items-start gap-1">
        {handle}
        <div className="min-w-0 flex-1">
          {overlay ? (
            <span className="block truncate font-medium text-indigo-600">{card.title}</span>
          ) : (
            <Link href={`/deals/${card.id}`} className="block break-words font-medium text-indigo-600 hover:underline">{card.title}</Link>
          )}
          <p className="truncate text-xs text-slate-600">{card.lead.name}{card.company ? ` · ${card.company.name}` : ""}</p>
        </div>
        <span title={card.owner.name} aria-label={`Owner ${card.owner.name}`} className="flex size-6 shrink-0 items-center justify-center rounded-full bg-slate-200 text-[10px] font-semibold text-slate-700">
          {initials(card.owner.name)}
        </span>
      </div>
      <div className="mt-2 flex items-center justify-between gap-2">
        <span className="font-semibold text-slate-900">{formatMoney(card.value)}</span>
        {card.closedAt && isClosedStage(card.stage) ? (
          <span className="text-xs text-slate-500">Closed {formatDate(card.closedAt)}</span>
        ) : card.expectedCloseDate ? (
          <span className={`inline-flex items-center gap-1 text-xs ${overdue ? "font-medium text-red-600" : "text-slate-500"}`} title={overdue ? "Expected close date has passed" : "Expected close"}>
            <Icon icon={faCalendarDay} />
            {formatDate(card.expectedCloseDate)}
          </span>
        ) : null}
      </div>
      {moveSelect && <div className="mt-2">{moveSelect}</div>}
    </article>
  );
}
