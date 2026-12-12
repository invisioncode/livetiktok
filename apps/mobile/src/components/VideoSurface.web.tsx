import { useEffect, useRef } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";

export interface VideoSurfaceProps {
  streamUrl: string;
  webStream?: unknown;
  style?: StyleProp<ViewStyle>;
  mirror?: boolean;
}

export function VideoSurface(props: VideoSurfaceProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (props.webStream && typeof MediaStream !== "undefined" && props.webStream instanceof MediaStream) {
      el.srcObject = props.webStream;
    }
  }, [props.webStream, props.streamUrl]);

  return (
    <View style={[styles.container, props.style]}>
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted={props.mirror}
        style={{
          width: "100%",
          height: "100%",
          objectFit: "cover",
          transform: props.mirror ? "scaleX(-1)" : undefined,
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    overflow: "hidden",
    backgroundColor: "#161822",
  },
});
