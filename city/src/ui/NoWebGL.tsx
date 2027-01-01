/** Shown when the browser cannot draw WebGL at all. */
export function NoWebGL() {
  return (
    <div className="ui-loading">
      <div style={{ fontSize: 22, fontWeight: 700 }}>3D view is not available</div>
      <div style={{ maxWidth: 380, textAlign: 'center', color: '#57504a', lineHeight: 1.6 }}>
        This browser cannot draw the 3D city (WebGL is turned off or unsupported).
        Try a current version of Chrome, Firefox, Edge or Safari, or turn on hardware acceleration.
      </div>
    </div>
  )
}