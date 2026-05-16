import { Tabs } from "expo-router";
import { Ionicons } from "@expo/vector-icons";

// Mono palette — same tokens as elsewhere in the app.
const COLOR = {
  bg: "#0a0a0a",
  surface: "#161616",
  border: "#1f1f1f",
  muted: "#888888",
  text: "#f0f0f0",
} as const;

/**
 * Bottom tab navigator — 3 tabs: Alarm (default), Account, History.
 *
 * Each tab is a top-level screen file in app/(tabs)/. The route name maps
 * to the filename: index.tsx → "/", wallet.tsx → "/wallet", etc.
 *
 * Ionicons are used for tab icons — they ship with Expo so no extra install.
 * All icons in their `-outline` variants so they read clearly at small sizes
 * on a dark bar, and switch to filled when the tab is active.
 */
export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        // Hide the per-tab Stack header — each tab will render its own title
        // inline so we don't get a double header bar.
        headerShown: false,
        tabBarStyle: {
          backgroundColor: COLOR.bg,
          borderTopColor: COLOR.border,
          borderTopWidth: 1,
          height: 64,
          paddingBottom: 8,
          paddingTop: 8,
        },
        tabBarActiveTintColor: COLOR.text,
        tabBarInactiveTintColor: COLOR.muted,
        tabBarLabelStyle: { fontSize: 11, fontWeight: "600" },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "Alarm",
          tabBarIcon: ({ color, focused }) => (
            <Ionicons
              name={focused ? "alarm" : "alarm-outline"}
              size={22}
              color={color}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="wallet"
        options={{
          title: "Account",
          tabBarIcon: ({ color, focused }) => (
            <Ionicons
              name={focused ? "wallet" : "wallet-outline"}
              size={22}
              color={color}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="history"
        options={{
          title: "History",
          tabBarIcon: ({ color, focused }) => (
            <Ionicons
              name={focused ? "time" : "time-outline"}
              size={22}
              color={color}
            />
          ),
        }}
      />
    </Tabs>
  );
}
