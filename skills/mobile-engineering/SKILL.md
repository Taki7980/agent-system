---
name: mobile-engineering
description: React Native/Expo and mobile architecture: offline-first state and sync queues, deep links, safe-area and keyboard handling, FlashList 60fps UI hygiene, permissions, and EAS releases.
---

# Mobile Engineering

Build smooth 60/120fps mobile screens that survive flaky networks, backgrounding, safe areas, and OS permission flows.

## 1. Layout, Navigation & Interaction
- Respect hardware insets everywhere (`react-native-safe-area-context` / SwiftUI/Compose safe-area APIs); handle software keyboards explicitly (`KeyboardAvoidingView` / `react-native-keyboard-controller`) so inputs and submit buttons never hide behind the keyboard.
- Use `FlashList` / virtualized lists (`keyExtractor`, stable `renderItem`, explicit `estimatedItemSize`) instead of `ScrollView` + `.map()` for dynamic lists.
- Keep animations and gestures on the **UI thread** (`react-native-reanimated` + `react-native-gesture-handler`, animating `transform`/`opacity`), avoiding JS-thread bridge chatter during scroll.
- Configure **universal / deep links** (`applinks` / `assetlinks` / Expo Router typed routes) with fallback handling for unauthenticated or invalid targets.

## 2. Offline-First State, Networking & Lifecycle
- Assume mobile networks drop mid-request: cache queries locally (TanStack Query persistence / SQLite / MMKV), show stale-while-revalidate UI immediately, and queue critical mutations with idempotency keys and backoff retry.
- Handle `AppState` transitions (`active` <-> `background`): pause timers/polling in background, refresh stale auth/data cleanly on foreground.
- Store tokens in hardware-backed storage (`expo-secure-store` / Keychain / EncryptedSharedPreferences), never plain `AsyncStorage`.

## 3. Permissions, Native Modules & Releases
- Request runtime permissions (camera, location, notifications) **just in time** in context with clear rationale, and handle permanent denial gracefully (link to OS Settings).
- Keep OTA updates (`expo-updates`) strictly compatible with native binary versions (runtimeVersion policy); never push JS referencing missing native modules.

## Verification
- Test on both iOS and Android (simulator/emulator or `device_open`) across light/dark, small/large font scale, notch/safe-area edges, offline/airplane toggle, and cold-start deep links. Run TypeScript + Jest/Detox/Maestro checks.
