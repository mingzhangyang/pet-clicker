import {memo} from 'react';

// Pure decoration. Keep the route separate from the map's live data.
export default memo(function PostcardScene() {
  return (
    <div className="postcard-scene" aria-hidden="true">
      <svg viewBox="0 0 1200 400" fill="none" strokeLinecap="round" strokeLinejoin="round">
        <g stroke="currentColor" strokeWidth="2">
          <path strokeDasharray="6 9" d="M4 212C97 147 236 294 265 209C286 152 216 177 247 217Q290 269 384 208M823 176C934 292 1053 214 1019 159C985 110 953 248 1114 124" />
          <path d="M1104 111l69-12-39 54-6-22zM1128 131l45-32-52 24-4 20 11-12" fill="var(--canvas)" />
          <path d="M98 155q-43-27-18-36 16-4 18 16 13-23 23-9 8 12-23 29Z" stroke="var(--accent-icon)" strokeWidth="3" />
        </g>
        <g fill="var(--cloud)">
          <path d="M153 86q-22-2-9-14t28-9q9-39 42-29 16 4 21 26 30-7 39 19-13 9-121 7M914 304q0-17 26-16 21-45 55-8 31-6 37 19-15 6-118 5" />
        </g>
        <path fill="var(--sun)" d="M398 22a34 34 0 1 0 .01 0" />
        <path fill="var(--moon)" d="M409 24a34 34 0 1 0 21 48q-48 4-21-48" />
        <g fill="var(--glint)">
          <defs><path id="postcard-star" d="M0-17Q2-2 13 0 2 2 0 17-2 2-13 0-2-2 0-17" /></defs>
          <use href="#postcard-star" x="378" y="148" />
          <use href="#postcard-star" x="819" y="264" />
          <use href="#postcard-star" x="928" y="73" />
          <circle cx="846" cy="238" r="4" /><circle cx="355" cy="129" r="4" />
        </g>
        <g stroke="var(--accent-icon)" strokeWidth="4">
          <path d="M801 121C743 93 786 63 797 95C825 52 849 98 801 121Z" />
          <path d="M416 250l-22-10m31-6-13-19m-2 52-15 3" />
        </g>
      </svg>
      <img className="scene-plant" src="/motifs/decor-sprout.webp" alt="" />
      <img className="scene-wings" src="/motifs/decor-butterfly.webp" alt="" />
    </div>
  );
});
