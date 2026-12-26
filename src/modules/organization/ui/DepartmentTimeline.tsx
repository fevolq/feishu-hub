import { IconHistory, IconLeft, IconRight, IconToRight } from "@arco-design/web-react/icon";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import type { TimelineBatch } from "./useDepartmentChanges";
import styles from "./DepartmentTimeline.module.css";

type TimelineProps = {
  batches: TimelineBatch[];
  index: number;
  onSelect: (index: number) => void;
};

export function nearestNode(offset: number, width: number, count: number) {
  if (width <= 0 || count <= 1) return 0;
  const fraction = Math.min(1, Math.max(0, offset / width));
  return Math.round(fraction * (count - 1));
}

export function DepartmentTimeline({ batches, index, onSelect }: TimelineProps) {
  const panel = useRef<HTMLElement>(null);
  const slider = useRef<HTMLDivElement>(null);
  const rail = useRef<HTMLDivElement>(null);
  const wheel = useRef({ delta: 0, lastEvent: 0, lastStep: -Infinity });
  const [width, setWidth] = useState(0);
  const last = batches.length - 1;
  const active = batches[index];
  const multiYear = batches[0].time.slice(0, 4) !== batches[last].time.slice(0, 4);
  const hasRepeatedDate = batches.some((b, i) => i > 0 && b.time.slice(0, 10) === batches[i - 1].time.slice(0, 10));
  const spacing = last ? width / last : width;
  const labelWidth = multiYear ? 96 : hasRepeatedDate ? 60 : 44;
  // Thin only the drawn ticks. Pointer and keyboard navigation still visit every batch.
  const tickStride = Math.max(1, Math.ceil(6 / (spacing || 1)));
  const stride = tickStride * Math.ceil(labelWidth / ((spacing || 1) * tickStride));
  const position = (i: number) => last ? (i / last * 100) + "%" : "50%";
  const thumbPosition = `var(--drag-position, ${position(index)})`;

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(rail.current!);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const element = panel.current!;
    function navigate(event: KeyboardEvent) {
      if (event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
      if (event.target !== document.body && !element.contains(event.target as Node)) return;
      let next = index;
      if (event.key === "ArrowLeft") next--;
      else if (event.key === "ArrowRight") next++;
      else if (event.target === slider.current && event.key === "Home") next = 0;
      else if (event.target === slider.current && event.key === "End") next = last;
      else return;
      event.preventDefault();
      if (next >= 0 && next <= last && next !== index) onSelect(next);
    }

    function scroll(event: WheelEvent) {
      if (event.ctrlKey || event.metaKey || !last) return;
      const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
      const direction = Math.sign(delta);
      const next = index + direction;
      if (!direction || next < 0 || next > last) return;
      event.preventDefault();
      const state = wheel.current;
      const now = performance.now();
      if (now - state.lastStep < 110) return;
      if (now - state.lastEvent > 180 || Math.sign(state.delta) !== direction) state.delta = 0;
      state.lastEvent = now;
      state.delta += event.deltaMode === 0 ? delta : direction * 40;
      if (Math.abs(state.delta) < 24) return;
      state.delta = 0;
      state.lastStep = now;
      onSelect(next);
    }

    window.addEventListener("keydown", navigate);
    element.addEventListener("wheel", scroll, { passive: false });
    return () => {
      window.removeEventListener("keydown", navigate);
      element.removeEventListener("wheel", scroll);
    };
  }, [index, last, onSelect]);

  function seek(event: PointerEvent<HTMLDivElement>, dragging = false) {
    const rect = rail.current!.getBoundingClientRect();
    const offset = event.clientX - rect.left;
    if (dragging) {
      // Follow the pointer continuously while the comparison snaps to the closest node.
      event.currentTarget.style.setProperty("--drag-position", Math.min(rect.width, Math.max(0, offset)) + "px");
    }
    const next = nearestNode(offset, rect.width, batches.length);
    if (next !== index) onSelect(next);
  }

  return (
    <section className={`work-surface ${styles.timeline}`} ref={panel} aria-label="变动时间轴">
      <div className={styles.toolbar}>
        <h2><IconHistory />变动时间轴</h2>
        <div className={styles.navigation}>
          <button type="button" aria-label="上一时间点" disabled={!index} onClick={() => onSelect(index - 1)}>
            <IconLeft />
          </button>
          <span><strong>{index + 1}</strong> / {batches.length}</span>
          <button type="button" aria-label="下一时间点" disabled={index === last} onClick={() => onSelect(index + 1)}>
            <IconRight />
          </button>
          <button type="button" className={styles.latest} disabled={index === last} onClick={() => onSelect(last)}>
            最新 <IconToRight />
          </button>
        </div>
      </div>
      <div
        ref={slider}
        className={styles.slider}
        role="slider"
        aria-label="选择变动时间点"
        aria-valuemin={1}
        aria-valuemax={batches.length}
        aria-valuenow={index + 1}
        aria-valuetext={`${active.time}，${active.changes.length} 条变动`}
        aria-disabled={!last}
        tabIndex={last ? 0 : -1}
        onPointerDown={event => {
          if (!last || !event.isPrimary || event.button !== 0) return;
          event.currentTarget.focus({ preventScroll: true });
          event.currentTarget.setPointerCapture(event.pointerId);
          seek(event);
        }}
        onPointerMove={event => {
          if (event.currentTarget.hasPointerCapture(event.pointerId)) seek(event, true);
        }}
        onLostPointerCapture={event => event.currentTarget.style.removeProperty("--drag-position")}
      >
        <div ref={rail} className={styles.rail} data-years={multiYear} data-compact={spacing < 60}>
          {last > 0 && <div className={styles.progress} style={{ width: thumbPosition }} />}
          {batches.map((batch, i) => {
            const selected = i === index;
            if (!selected && i % tickStride !== 0) return null;
            const date = batch.time.slice(0, 10);
            const sameDay = [batches[i - 1], batches[i + 1]].some(b => b?.time.startsWith(date));
            const showLabel = selected || (i % stride === 0 && Math.abs(i - index) >= stride);
            return (
              <span
                key={batch.capturedAt}
                title={`${batch.time} · ${batch.changes.length} 条变动`}
                className={styles.node}
                style={{ left: position(i) }}
                data-selected={selected}
                data-past={i < index}
                data-dense={spacing < 16}
              >
                {showLabel && <time dateTime={batch.capturedAt}>{multiYear ? date : date.slice(5).replace("-", ".")}</time>}
                <span className={styles.dot} />
                {showLabel && <span className={styles.count}>{sameDay ? batch.time.slice(11) : batch.changes.length + " 条"}</span>}
              </span>
            );
          })}
          <span className={styles.thumb} style={{ left: thumbPosition }} />
        </div>
      </div>
    </section>
  );
}
