import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { AuthProvider } from "../src/context/AuthContext";
import { PreviewProvider } from "../src/preview/PreviewContext";
import { WebPreviewFrame } from "../src/preview/WebPreviewFrame";
import { COLORS } from "../src/theme/tokens";

export default function RootLayout() {
  return (
    <PreviewProvider>
      <AuthProvider>
        <StatusBar style="light" />
        <WebPreviewFrame>
          <Stack
            screenOptions={{
              headerStyle: { backgroundColor: COLORS.bg },
              headerTintColor: COLORS.textPrimary,
              contentStyle: { backgroundColor: COLORS.bg },
            }}
          >
            <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
            <Stack.Screen name="(auth)/login" options={{ title: "Sign In", headerShown: false }} />
            <Stack.Screen name="(auth)/register" options={{ title: "Create Account" }} />
            <Stack.Screen name="settings" options={{ title: "Settings" }} />
            <Stack.Screen name="room/[roomId]" options={{ title: "Live Room" }} />
          </Stack>
        </WebPreviewFrame>
      </AuthProvider>
    </PreviewProvider>
  );
}
