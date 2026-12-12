import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";

export default function RootLayout() {
  return (
    <>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: "#0e0f14" },
          headerTintColor: "#f8fafc",
          contentStyle: { backgroundColor: "#0e0f14" },
        }}
      />
    </>
  );
}
