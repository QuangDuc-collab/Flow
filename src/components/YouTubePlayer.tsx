/**
 * Trình phát YouTube nhúng qua IFrame API trong WebView.
 * Hỗ trợ: seek, tua lại, tốc độ (kể cả 0.85x / 1.15x), vòng lặp A–B có khoảng nghỉ,
 * phát 1 đoạn (clip) rồi dừng, hàng đợi lệnh trước khi ready, và báo thời gian ~5 lần/giây.
 */
import React, { forwardRef, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Linking, StyleSheet, Text, View } from 'react-native';
import { WebView, WebViewMessageEvent, WebViewProps } from 'react-native-webview';
import { C } from '../theme';

const RNWebView = WebView as unknown as React.ComponentType<
  WebViewProps & { ref?: React.Ref<{ injectJavaScript: (s: string) => void }> }
>;

export interface PlayerHandle {
  play: () => void;
  pause: () => void;
  seek: (t: number, play?: boolean) => void;
  rewind: (sec?: number) => void;
  setRate: (r: number) => void;
  loop: (start: number, end: number, gapSec?: number) => void;
  clip: (start: number, end: number) => void;
  stopLoop: () => void;
  getTime: () => number;
}

export type PlayerEvent = 'ready' | 'playing' | 'paused' | 'ended' | 'loopPause' | 'clipEnd';

interface Props {
  videoId: string;
  start?: number;
  onTime?: (t: number) => void;
  onEvent?: (e: PlayerEvent) => void;
  style?: object;
}

const html = (videoId: string, start: number) => `<!DOCTYPE html><html><head>
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<meta name="referrer" content="strict-origin-when-cross-origin">
<style>html,body{margin:0;padding:0;background:#000;height:100%;overflow:hidden}#player{position:absolute;inset:0;width:100%;height:100%}</style>
</head><body><div id="player"></div>
<script>
var player,ready=false,rate=1,loop=null,clip=null,waitTimer=null,queued=null;
function post(o){try{window.ReactNativeWebView.postMessage(JSON.stringify(o))}catch(e){}}
var tag=document.createElement('script');tag.src='https://www.youtube.com/iframe_api';document.head.appendChild(tag);
function onYouTubeIframeAPIReady(){
  player=new YT.Player('player',{videoId:'${videoId}',width:'100%',height:'100%',
    playerVars:{playsinline:1,rel:0,modestbranding:1,controls:1,start:${Math.floor(start)},iv_load_policy:3,fs:0,cc_load_policy:0,enablejsapi:1,origin:'https://www.youtube.com'},
    events:{
      onReady:function(){
        ready=true;
        applyRate();
        post({type:'ready',duration:player.getDuration()});
        if(queued){var q=queued;queued=null;window.cmd(q);}
      },
      onStateChange:function(e){if(e.data===1)applyRate();post({type:'state',state:e.data})},
      onError:function(e){post({type:'error',code:e.data})}
    }});
}
function videoEl(){try{var f=document.querySelector('iframe');return f&&f.contentDocument&&f.contentDocument.querySelector('video')}catch(e){return null}}
function applyRate(){try{player.setPlaybackRate(rate)}catch(e){}var v=videoEl();if(v&&Math.abs(v.playbackRate-rate)>0.01){v.playbackRate=rate}}
function clearWait(){if(waitTimer){clearTimeout(waitTimer);waitTimer=null}}
setInterval(function(){
  if(!ready)return;
  var t=player.getCurrentTime()||0;
  if(loop&&!waitTimer&&t>=loop.end){
    player.pauseVideo();post({type:'loopPause'});
    waitTimer=setTimeout(function(){waitTimer=null;if(loop){player.seekTo(loop.start,true);player.playVideo()}},loop.gap*1000);
  }else if(clip&&t>=clip.end){clip=null;player.pauseVideo();post({type:'clipEnd'})}
  var v=videoEl();if(v&&Math.abs(v.playbackRate-rate)>0.01){v.playbackRate=rate}
  post({type:'time',t:t});
},200);
window.cmd=function(c){
  if(!ready){if(c.type==='rate')rate=c.r;else queued=c;return;}
  switch(c.type){
    case 'play':player.playVideo();break;
    case 'pause':clearWait();player.pauseVideo();break;
    case 'seek':clearWait();loop=null;clip=null;player.seekTo(c.t,true);if(c.play)player.playVideo();break;
    case 'rate':rate=c.r;applyRate();break;
    case 'loop':clearWait();clip=null;loop={start:c.start,end:c.end,gap:c.gap};player.seekTo(c.start,true);player.playVideo();break;
    case 'clip':clearWait();loop=null;clip={end:c.end};player.seekTo(c.start,true);player.playVideo();break;
    case 'stop':clearWait();loop=null;clip=null;break;
  }
};
</script></body></html>`;

export const YouTubePlayer = forwardRef<PlayerHandle, Props>(function YouTubePlayer(
  { videoId, start = 0, onTime, onEvent, style },
  ref,
) {
  const web = useRef<{ injectJavaScript: (s: string) => void }>(null);
  const time = useRef(start);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<number | null>(null);
  // Chỉ tạo HTML khi đổi video để không reload player
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const source = useMemo(() => ({ html: html(videoId, start), baseUrl: 'https://www.youtube.com' }), [videoId]);

  const send = (c: object) => web.current?.injectJavaScript(`window.cmd && window.cmd(${JSON.stringify(c)}); true;`);

  useImperativeHandle(ref, () => ({
    play: () => send({ type: 'play' }),
    pause: () => send({ type: 'pause' }),
    seek: (t, play = true) => send({ type: 'seek', t: Math.max(0, t), play }),
    rewind: (sec = 5) => send({ type: 'seek', t: Math.max(0, time.current - sec), play: true }),
    setRate: (r) => send({ type: 'rate', r }),
    loop: (s, e, gap = 2) => send({ type: 'loop', start: Math.max(0, s), end: e, gap }),
    clip: (s, e) => send({ type: 'clip', start: Math.max(0, s), end: e }),
    stopLoop: () => send({ type: 'stop' }),
    getTime: () => time.current,
  }));

  const onMessage = (e: WebViewMessageEvent) => {
    let m: any;
    try {
      m = JSON.parse(e.nativeEvent.data);
    } catch {
      return;
    }
    if (m.type === 'time') {
      time.current = m.t;
      onTime?.(m.t);
    } else if (m.type === 'ready') {
      setReady(true);
      onEvent?.('ready');
    } else if (m.type === 'state') {
      if (m.state === 1) onEvent?.('playing');
      else if (m.state === 2) onEvent?.('paused');
      else if (m.state === 0) onEvent?.('ended');
    } else if (m.type === 'loopPause' || m.type === 'clipEnd') {
      onEvent?.(m.type);
    } else if (m.type === 'error') {
      setError(m.code);
    }
  };

  return (
    <View style={[styles.wrap, style]}>
      <RNWebView
        ref={web}
        source={source}
        originWhitelist={['*']}
        onMessage={onMessage}
        javaScriptEnabled
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        allowsFullscreenVideo={false}
        scrollEnabled={false}
        bounces={false}
        style={styles.web}
        onShouldStartLoadWithRequest={(req: { isTopFrame?: boolean; url: string }) => {
          if (req.isTopFrame === false) return true;
          const u = req.url ?? '';
          if (
            u === 'https://www.youtube.com' ||
            u === 'https://www.youtube.com/' ||
            u.startsWith('https://www.youtube.com/embed/') ||
            u.startsWith('about:') ||
            u.startsWith('data:')
          ) {
            return true;
          }
          if (u.startsWith('http://') || u.startsWith('https://')) {
            Linking.openURL(u).catch(() => {});
          }
          return false;
        }}
      />
      {!ready && !error ? (
        <View style={styles.overlay} pointerEvents="none">
          <ActivityIndicator color={C.textDim} />
        </View>
      ) : null}
      {error ? (
        <View style={styles.overlay}>
          <Text style={{ color: C.textDim, textAlign: 'center', paddingHorizontal: 24 }}>
            Không phát được video (mã {error}). Video có thể bị chặn nhúng — bạn vẫn có thể đọc transcript.
          </Text>
        </View>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: { width: '100%', aspectRatio: 16 / 9, backgroundColor: '#000', overflow: 'hidden' },
  web: { flex: 1, backgroundColor: '#000' },
  overlay: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', backgroundColor: '#000' },
});
