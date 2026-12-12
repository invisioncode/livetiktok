import type { StyleProp, ViewStyle } from "react-native";
import { RTCView } from "react-native-webrtc";

export interface VideoSurfaceProps {
  streamUrl: string;
  webStream?: unknown;
  style?: StyleProp<ViewStyle>;
  mirror?: boolean;
}

export function VideoSurface(props: VideoSurfaceProps) {
  return (
    <RTCView
      streamURL={props.streamUrl}
      style={props.style}
      objectFit="cover"
      mirror={props.mirror ?? false}
    />
  );
}
