"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { CityScene } from "@/components/city/scene";
import type { TierFilter } from "@/lib/city";
import type { Pose } from "@/lib/pose";
import type { ResidentDTO, Thresholds } from "@/lib/types";

export type CityHandle = {
  setData: (residents: ResidentDTO[], thresholds: Thresholds) => void;
  setFilter: (filter: TierFilter) => void;
  setCommerce: (input: { poses: Pose[]; upgrades: Record<string, string[]>; onSponsor: (pose: Pose) => void; onImpression: (slotId: string, campaignId: string) => void }) => void;
  focus: (handle: string) => boolean;
  focusSlot: (slotId: string) => boolean;
  setHome: (handle: string | null) => void;
  highlight: (handle: string | null) => void;
  frameCity: () => void;
};

type Props = {
  onSelect: (handle: string | null) => void;
  onReady: () => void;
  onError: (message: string) => void;
};

export const CityCanvas = forwardRef<CityHandle, Props>(function CityCanvas({ onSelect, onReady, onError }, ref) {
  const hostRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<CityScene | null>(null);
  const onSelectRef = useRef(onSelect);
  const onReadyRef = useRef(onReady);
  const onErrorRef = useRef(onError);
  onSelectRef.current = onSelect;
  onReadyRef.current = onReady;
  onErrorRef.current = onError;
  const pendingData = useRef<{ residents: ResidentDTO[]; thresholds: Thresholds } | null>(null);
  const pendingFilter = useRef<TierFilter>("all");

  useImperativeHandle(
    ref,
    () => ({
      setData(residents, thresholds) {
        pendingData.current = { residents, thresholds };
        sceneRef.current?.setData(residents, thresholds);
      },
      setFilter(filter) {
        pendingFilter.current = filter;
        sceneRef.current?.setFilter(filter);
      },
      focus(handle) {
        return sceneRef.current?.focus(handle) ?? false;
      },
      highlight(handle) {
        sceneRef.current?.highlight(handle);
      },
      frameCity() {
        sceneRef.current?.frameCity();
      },
      setCommerce(input) {
        sceneRef.current?.setCommerce(input);
      },
      focusSlot(slotId) {
        return sceneRef.current?.focusSlot(slotId) ?? false;
      },
      setHome(handle) {
        sceneRef.current?.setHome(handle);
      },
    }),
    [],
  );

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let scene: CityScene | null = null;
    try {
      scene = new CityScene(host, (handle) => onSelectRef.current(handle));
      sceneRef.current = scene;
      if (pendingData.current) scene.setData(pendingData.current.residents, pendingData.current.thresholds);
      scene.setFilter(pendingFilter.current);
      onReadyRef.current();
    } catch (error) {
      console.error(error);
      host.replaceChildren();
      onErrorRef.current("This browser couldn't start the 3D city.");
    }
    return () => {
      scene?.dispose();
      sceneRef.current = null;
    };
  }, []);

  return <div ref={hostRef} className="absolute inset-0" />;
});
