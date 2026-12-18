import { useEffect, useRef, useState } from "react";

export type BrandStripItem = {
  id: string;
  name: string;
};

interface HorizontalBrandStripProps {
  brands: BrandStripItem[];
  selectedBrandId: string;
  onSelect: (brandId: string) => void;
  allLabel: string;
  ariaLabel?: string;
}

export function HorizontalBrandStrip({
  brands,
  selectedBrandId,
  onSelect,
  allLabel,
  ariaLabel = "Filtrar por marca",
}: HorizontalBrandStripProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const dragState = useRef<{
    active: boolean;
    startX: number;
    startScrollLeft: number;
    moved: boolean;
  }>({
    active: false,
    startX: 0,
    startScrollLeft: 0,
    moved: false,
  });
  const suppressClickRef = useRef(false);
  const [dragging, setDragging] = useState(false);

  // Translate vertical mouse-wheel rotation into horizontal scrolling on desktop/laptop.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    const handleWheel = (event: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth) return;
      if (Math.abs(event.deltaY) > Math.abs(event.deltaX) && event.deltaY !== 0) {
        event.preventDefault();
        el.scrollLeft += event.deltaY;
      }
    };

    el.addEventListener("wheel", handleWheel, { passive: false });
    return () => {
      el.removeEventListener("wheel", handleWheel);
    };
  }, []);

  // Mouse cursor drag-to-scroll for desktop/laptop; touch devices use native swipe.
  useEffect(() => {
    const handleMouseMove = (event: MouseEvent) => {
      const state = dragState.current;
      const el = scrollRef.current;
      if (!state.active || !el) return;

      const deltaX = event.clientX - state.startX;
      if (Math.abs(deltaX) > 4) {
        state.moved = true;
      }
      if (state.moved) {
        el.scrollLeft = state.startScrollLeft - deltaX;
      }
    };

    const handleMouseUp = () => {
      const state = dragState.current;
      if (!state.active) return;
      if (state.moved) {
        suppressClickRef.current = true;
        window.setTimeout(() => {
          suppressClickRef.current = false;
        }, 50);
      }
      state.active = false;
      state.moved = false;
      setDragging(false);
    };

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
    };
  }, []);

  const handleMouseDown = (event: React.MouseEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    const el = scrollRef.current;
    if (!el) return;
    suppressClickRef.current = false;
    dragState.current = {
      active: true,
      startX: event.clientX,
      startScrollLeft: el.scrollLeft,
      moved: false,
    };
    setDragging(true);
  };

  const handleClickCapture = (event: React.MouseEvent<HTMLDivElement>) => {
    if (suppressClickRef.current) {
      event.preventDefault();
      event.stopPropagation();
      suppressClickRef.current = false;
    }
  };

  return (
    <div
      ref={scrollRef}
      role="region"
      aria-label={ariaLabel}
      onMouseDown={handleMouseDown}
      onClickCapture={handleClickCapture}
      className={`scrollbar-hide flex w-full touch-pan-x select-none items-center gap-2 overflow-x-auto pb-1 ${
        dragging ? "cursor-grabbing" : "cursor-grab"
      }`}
    >
      <button
        type="button"
        draggable={false}
        onClick={() => onSelect("all")}
        className={`shrink-0 whitespace-nowrap rounded-xl border px-3.5 py-2 text-xs font-semibold transition-all duration-150 sm:px-4 sm:py-2 sm:text-sm ${
          selectedBrandId === "all"
            ? "border-app-accent bg-app-accent text-primary-foreground shadow-xs"
            : "border-app-border bg-card text-app-text hover:border-app-accent/50 hover:bg-muted/70"
        }`}
      >
        {allLabel}
      </button>
      {brands.map((brand) => {
        const active = selectedBrandId === brand.id;
        return (
          <button
            key={brand.id}
            type="button"
            draggable={false}
            onClick={() => onSelect(brand.id)}
            className={`shrink-0 whitespace-nowrap rounded-xl border px-3.5 py-2 text-xs font-semibold transition-all duration-150 sm:px-4 sm:py-2 sm:text-sm ${
              active
                ? "border-app-accent bg-app-accent text-primary-foreground shadow-xs"
                : "border-app-border bg-card text-app-text hover:border-app-accent/50 hover:bg-muted/70"
            }`}
          >
            {brand.name}
          </button>
        );
      })}
    </div>
  );
}
