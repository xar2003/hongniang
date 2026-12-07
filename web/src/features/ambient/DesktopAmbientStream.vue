<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import { Sparkles } from 'lucide-vue-next';
import type { AmbientStreamItem, AmbientStreamResponse } from '@/types';
import { clientGet } from '@/api/clientApi';
import AmbientDetailModal from './AmbientDetailModal.vue';

interface AmbientPillSlot {
  slotId: number;
  cycleKey: number;
  lane: number;
  scale: number;
  opacity: number;
  durationSec: number;
  delaySec: number;
  item: AmbientStreamItem;
}

const STORAGE_KEY = 'hn_ambient_stream_enabled_v1';
const LANE_COUNT = 12;

function readInitialEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === '0' || raw === 'false') return false;
  } catch {
    // Ignore storage errors
  }
  return true;
}

function randomBetween(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function laneTop(lane: number): string {
  const clamped = Math.max(0, Math.min(LANE_COUNT - 1, lane));
  const pct = 10 + (clamped / (LANE_COUNT - 1)) * 76;
  return `${pct.toFixed(2)}%`;
}

const enabled = ref(readInitialEnabled());
const items = ref<AmbientStreamItem[]>([]);
const slots = ref<AmbientPillSlot[]>([]);
const activeItem = ref<AmbientStreamItem | null>(null);
const modalOpen = ref(false);

const laneLastUsed = Array<number>(LANE_COUNT).fill(0);
let spawnSeq = 0;
let itemCursor = 0;

const hasEnoughItems = computed(() => items.value.length >= 2);

function pickNextItem(): AmbientStreamItem {
  const list = items.value;
  const chosen = list[itemCursor % list.length];
  itemCursor += 1;
  return chosen;
}

function pickFreeLane(excludeSlotId?: number): number {
  const occupied = new Set<number>();
  for (const s of slots.value) {
    if (s.slotId !== excludeSlotId) {
      occupied.add(s.lane);
    }
  }

  const freeLanes: number[] = [];
  for (let i = 0; i < LANE_COUNT; i += 1) {
    if (!occupied.has(i)) freeLanes.push(i);
  }

  let chosenLane = 0;
  if (freeLanes.length > 0) {
    // Randomly choose from unoccupied lanes for organic scatter
    chosenLane = freeLanes[Math.floor(Math.random() * freeLanes.length)];
  } else {
    // Fallback to least-recently-used lane
    let minSeq = Number.POSITIVE_INFINITY;
    for (let i = 0; i < LANE_COUNT; i += 1) {
      if (laneLastUsed[i] < minSeq) {
        minSeq = laneLastUsed[i];
        chosenLane = i;
      }
    }
  }

  spawnSeq += 1;
  laneLastUsed[chosenLane] = spawnSeq;
  return chosenLane;
}

function buildRandomVisuals() {
  const scale = Number(randomBetween(0.85, 1.12).toFixed(3));
  const scaleRatio = (scale - 0.85) / (1.12 - 0.85);
  const rawOpacity = 0.52 + scaleRatio * 0.28 + randomBetween(-0.04, 0.06);
  const opacity = Number(Math.min(0.86, Math.max(0.48, rawOpacity)).toFixed(3));
  const durationSec = Number(randomBetween(26, 52).toFixed(2));
  return { scale, opacity, durationSec };
}

function initSlots() {
  if (items.value.length < 2) {
    slots.value = [];
    return;
  }

  const slotCount = Math.min(8, Math.max(4, items.value.length * 2));
  const half = Math.ceil(slotCount / 2);
  const created: AmbientPillSlot[] = [];
  const usedInitialLanes = new Set<number>();

  for (let idx = 0; idx < slotCount; idx += 1) {
    // Pick distinct initial lanes across 0..11
    const available: number[] = [];
    for (let l = 0; l < LANE_COUNT; l += 1) {
      if (!usedInitialLanes.has(l)) available.push(l);
    }
    const lane =
      available.length > 0
        ? available[Math.floor(Math.random() * available.length)]
        : idx % LANE_COUNT;
    usedInitialLanes.add(lane);
    spawnSeq += 1;
    laneLastUsed[lane] = spawnSeq;

    const { scale, opacity, durationSec } = buildRandomVisuals();
    // Stagger initial mount: half already mid-screen (negative delay), half entering smoothly
    const delaySec =
      idx < half
        ? Number((-1 * randomBetween(2 + idx * 3.2, 5.5 + idx * 3.8)).toFixed(2))
        : Number(randomBetween(0.6 + (idx - half) * 1.6, 2.5 + (idx - half) * 2.1).toFixed(2));

    created.push({
      slotId: idx,
      cycleKey: 0,
      lane,
      scale,
      opacity,
      durationSec,
      delaySec: Math.max(-18, Math.min(8, delaySec)),
      item: pickNextItem(),
    });
  }

  slots.value = created;
}

function respawnSlot(slotId: number) {
  if (items.value.length < 2) return;
  const idx = slots.value.findIndex((s) => s.slotId === slotId);
  if (idx < 0) return;

  const prev = slots.value[idx];
  const nextLane = pickFreeLane(slotId);
  const { scale, opacity, durationSec } = buildRandomVisuals();
  const delaySec = Number(randomBetween(0.2, 2.4).toFixed(2));

  const nextSlots = [...slots.value];
  nextSlots[idx] = {
    slotId,
    cycleKey: prev.cycleKey + 1,
    lane: nextLane,
    scale,
    opacity,
    durationSec,
    delaySec,
    item: pickNextItem(),
  };
  slots.value = nextSlots;
}

function toggleAmbient() {
  enabled.value = !enabled.value;
  try {
    localStorage.setItem(STORAGE_KEY, enabled.value ? '1' : '0');
  } catch {
    // Ignore storage errors
  }
  if (enabled.value && slots.value.length === 0 && items.value.length >= 2) {
    initSlots();
  }
}

function openDetail(item: AmbientStreamItem) {
  activeItem.value = item;
  modalOpen.value = true;
}

onMounted(async () => {
  try {
    const res = await clientGet<AmbientStreamResponse>('/api/client/ambient-stream');
    if (Array.isArray(res?.items) && res.items.length >= 2) {
      items.value = res.items;
      initSlots();
    }
  } catch {
    // Gracefully stay silent if ambient stream unavailable
  }
});
</script>

<template>
  <!-- 12-Lane Organic Randomized Ambient Floating Layer (Desktop lg+ ONLY, strictly z-0 underneath z-10 cards) -->
  <div
    v-if="hasEnoughItems && enabled"
    aria-label="缘分氛围弹幕"
    class="ambient-mask-fade hidden lg:block fixed inset-0 z-0 pointer-events-none overflow-hidden select-none"
  >
    <button
      v-for="slot in slots"
      :key="`${slot.slotId}-${slot.cycleKey}`"
      type="button"
      class="pointer-events-auto cursor-pointer ambient-pill-glide absolute left-0 inline-flex items-center gap-2 px-4 py-2 rounded-full border backdrop-blur-xs shadow-[0_2px_10px_rgba(28,25,23,0.04)] text-xs font-medium max-w-[300px] whitespace-nowrap transition-shadow hover:shadow-md"
      :class="
        slot.item.type === 'celebration'
          ? 'bg-[#fdf8ee]/85 hover:bg-[#fdf8ee] border-[#e8cc92]/80 text-[#7a5215]'
          : 'bg-white/80 hover:bg-white border-stone-200/85 text-stone-700'
      "
      :style="{
        top: laneTop(slot.lane),
        opacity: slot.opacity,
        '--pill-scale': String(slot.scale),
        animationDuration: `${slot.durationSec}s`,
        animationDelay: `${slot.delaySec}s`,
      }"
      @animationend="respawnSlot(slot.slotId)"
      @click="openDetail(slot.item)"
    >
      <template v-if="slot.item.type === 'celebration'">
        <span class="shrink-0 font-bold text-[#c41010]">🌹 喜报</span>
        <span class="truncate">{{ slot.item.summary }}</span>
      </template>
      <template v-else>
        <span class="shrink-0 text-[#9a6b1f] font-semibold">
          💬「{{ slot.item.authorLabel || '匿名' }}」
        </span>
        <span class="truncate">{{ slot.item.summary }}</span>
        <span
          v-if="slot.item.likeCount && slot.item.likeCount > 0"
          class="shrink-0 text-[11px] text-[#c41010]/85 font-semibold tabular-nums"
        >
          ♥ {{ slot.item.likeCount }}
        </span>
      </template>
    </button>
  </div>

  <!-- Subtle Bottom-Left Desktop-Only Toggle Pill -->
  <button
    v-if="hasEnoughItems"
    type="button"
    class="hidden lg:inline-flex fixed bottom-4 left-4 z-20 items-center gap-1.5 px-3 py-1.5 rounded-full border backdrop-blur-md text-[11px] font-semibold shadow-xs transition active:scale-95"
    :class="
      enabled
        ? 'bg-white/85 hover:bg-white border-[#e8cc92] text-[#7a5215]'
        : 'bg-white/75 hover:bg-white border-stone-200 text-stone-500'
    "
    @click="toggleAmbient"
  >
    <Sparkles class="w-3.5 h-3.5" :class="enabled ? 'text-[#c8923b]' : 'text-stone-400'" />
    <span>氛围弹幕 {{ enabled ? '开' : '关' }}</span>
  </button>

  <!-- Click-to-Inspect Detail Modal -->
  <AmbientDetailModal
    :open="modalOpen"
    :item="activeItem"
    @close="modalOpen = false"
  />
</template>
