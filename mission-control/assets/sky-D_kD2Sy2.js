import{i as e,s as t,u as n}from"./index-BiQJdWiU.js";import{At as r,Bt as i,D as a,Dt as o,E as s,Et as c,Ft as l,H as u,Ht as d,I as f,It as p,Jt as m,K as h,Kt as g,M as ee,N as _,Ot as te,ShaderLib as v,UniformsLib as y,Ut as b,Yt as x,Zt as ne,c as re,et as ie,i as S,kt as ae,nt as C,o as w,q as oe,qt as se,rt as ce,s as T,tt as E,v as D,vt as le,w as ue,zt as de}from"./three.module-Da3wd2Vp.js";import{i as fe,t as pe}from"./files-OhU9t2rB.js";var me=new S,O=new m,he=class extends ee{constructor(){super(),this.isLineSegmentsGeometry=!0,this.type=`LineSegmentsGeometry`,this.setIndex([0,2,1,2,3,1,2,4,3,4,5,3,4,6,5,6,7,5]),this.setAttribute(`position`,new ue([-1,2,0,1,2,0,-1,1,0,1,1,0,-1,0,0,1,0,0,-1,-1,0,1,-1,0],3)),this.setAttribute(`uv`,new ue([-1,2,1,2,-1,1,1,1,-1,-1,1,-1,-1,-2,1,-2],2))}applyMatrix4(e){let t=this.attributes.instanceStart,n=this.attributes.instanceEnd;return t!==void 0&&(t.applyMatrix4(e),n.applyMatrix4(e),t.needsUpdate=!0),this.boundingBox!==null&&this.computeBoundingBox(),this.boundingSphere!==null&&this.computeBoundingSphere(),this}setPositions(e){let t;e instanceof Float32Array?t=e:Array.isArray(e)&&(t=new Float32Array(e));let n=new _(t,6,1);return this.setAttribute(`instanceStart`,new f(n,3,0)),this.setAttribute(`instanceEnd`,new f(n,3,3)),this.instanceCount=this.attributes.instanceStart.count,this.computeBoundingBox(),this.computeBoundingSphere(),this}setColors(e){let t;e instanceof Float32Array?t=e:Array.isArray(e)&&(t=new Float32Array(e));let n=new _(t,6,1);return this.setAttribute(`instanceColorStart`,new f(n,3,0)),this.setAttribute(`instanceColorEnd`,new f(n,3,3)),this}fromWireframeGeometry(e){return this.setPositions(e.attributes.position.array),this}fromEdgesGeometry(e){return this.setPositions(e.attributes.position.array),this}fromMesh(e){return this.fromWireframeGeometry(new ne(e.geometry)),this}fromLineSegments(e){let t=e.geometry;return this.setPositions(t.attributes.position.array),this}computeBoundingBox(){this.boundingBox===null&&(this.boundingBox=new S);let e=this.attributes.instanceStart,t=this.attributes.instanceEnd;e!==void 0&&t!==void 0&&(this.boundingBox.setFromBufferAttribute(e),me.setFromBufferAttribute(t),this.boundingBox.union(me))}computeBoundingSphere(){this.boundingSphere===null&&(this.boundingSphere=new l),this.boundingBox===null&&this.computeBoundingBox();let e=this.attributes.instanceStart,t=this.attributes.instanceEnd;if(e!==void 0&&t!==void 0){let n=this.boundingSphere.center;this.boundingBox.getCenter(n);let r=0;for(let i=0,a=e.count;i<a;i++)O.fromBufferAttribute(e,i),r=Math.max(r,n.distanceToSquared(O)),O.fromBufferAttribute(t,i),r=Math.max(r,n.distanceToSquared(O));this.boundingSphere.radius=Math.sqrt(r),isNaN(this.boundingSphere.radius)&&console.error(`THREE.LineSegmentsGeometry.computeBoundingSphere(): Computed radius is NaN. The instanced position data is likely to have NaN values.`,this)}}toJSON(){}};y.line={worldUnits:{value:1},linewidth:{value:1},resolution:{value:new se},dashOffset:{value:0},dashScale:{value:1},dashSize:{value:1},gapSize:{value:1}},v.line={uniforms:g.merge([y.common,y.fog,y.line]),vertexShader:`
		#include <common>
		#include <color_pars_vertex>
		#include <fog_pars_vertex>
		#include <logdepthbuf_pars_vertex>
		#include <clipping_planes_pars_vertex>

		uniform float linewidth;
		uniform vec2 resolution;

		attribute vec3 instanceStart;
		attribute vec3 instanceEnd;

		attribute vec3 instanceColorStart;
		attribute vec3 instanceColorEnd;

		#ifdef WORLD_UNITS

			varying vec4 worldPos;
			varying vec3 worldStart;
			varying vec3 worldEnd;

			#ifdef USE_DASH

				varying vec2 vUv;

			#endif

		#else

			varying vec2 vUv;

		#endif

		#ifdef USE_DASH

			uniform float dashScale;
			attribute float instanceDistanceStart;
			attribute float instanceDistanceEnd;
			varying float vLineDistance;

		#endif

		float trimSegmentAlpha( const in vec4 start, const in vec4 end ) {

			// compute the interpolation factor needed to trim the segment so it terminates
			// between the camera plane and the near plane

			// conservative estimate of the near plane
			float a = projectionMatrix[ 2 ][ 2 ]; // 3nd entry in 3th column
			float b = projectionMatrix[ 3 ][ 2 ]; // 3nd entry in 4th column

			// we need different nearEstimate formula for reversed and default depth buffer
			// a is positive with a reversed depth buffer so it can be used for controlling the code flow
			float nearEstimate = ( a > 0.0 ) ? ( - b / ( a + 1.0 ) ) : ( - 0.5 * b / a );

			return ( nearEstimate - start.z ) / ( end.z - start.z );

		}

		void main() {

			#ifdef USE_COLOR

				vColor.xyz = ( position.y < 0.5 ) ? instanceColorStart : instanceColorEnd;

			#endif

			float aspect = resolution.x / resolution.y;

			// camera space
			vec4 start = modelViewMatrix * vec4( instanceStart, 1.0 );
			vec4 end = modelViewMatrix * vec4( instanceEnd, 1.0 );

			#ifdef USE_DASH

				float lineDistanceStart = dashScale * instanceDistanceStart;
				float lineDistanceEnd = dashScale * instanceDistanceEnd;

			#endif

			#ifdef WORLD_UNITS

				worldStart = start.xyz;
				worldEnd = end.xyz;

			#else

				vUv = uv;

			#endif

			// special case for perspective projection, and segments that terminate either in, or behind, the camera plane
			// clearly the gpu firmware has a way of addressing this issue when projecting into ndc space
			// but we need to perform ndc-space calculations in the shader, so we must address this issue directly
			// perhaps there is a more elegant solution -- WestLangley

			bool perspective = ( projectionMatrix[ 2 ][ 3 ] == - 1.0 ); // 4th entry in the 3rd column

			if ( perspective ) {

				if ( start.z < 0.0 && end.z >= 0.0 ) {

					float alpha = trimSegmentAlpha( start, end );
					end.xyz = mix( start.xyz, end.xyz, alpha );

					#ifdef USE_DASH

						lineDistanceEnd = mix( lineDistanceStart, lineDistanceEnd, alpha );

					#endif

				} else if ( end.z < 0.0 && start.z >= 0.0 ) {

					float alpha = trimSegmentAlpha( end, start );
					start.xyz = mix( end.xyz, start.xyz, alpha );

					#ifdef USE_DASH

						lineDistanceStart = mix( lineDistanceEnd, lineDistanceStart, alpha );

					#endif

				}

			}

			#ifdef USE_DASH

				vLineDistance = ( position.y < 0.5 ) ? lineDistanceStart : lineDistanceEnd;
				vUv = uv;

			#endif

			// clip space
			vec4 clipStart = projectionMatrix * start;
			vec4 clipEnd = projectionMatrix * end;

			// ndc space
			vec3 ndcStart = clipStart.xyz / clipStart.w;
			vec3 ndcEnd = clipEnd.xyz / clipEnd.w;

			// direction
			vec2 dir = ndcEnd.xy - ndcStart.xy;

			// account for clip-space aspect ratio
			dir.x *= aspect;
			dir = normalize( dir );

			#ifdef WORLD_UNITS

				vec3 worldDir = normalize( end.xyz - start.xyz );
				vec3 tmpFwd = normalize( mix( start.xyz, end.xyz, 0.5 ) );
				vec3 worldUp = normalize( cross( worldDir, tmpFwd ) );
				vec3 worldFwd = cross( worldDir, worldUp );
				worldPos = position.y < 0.5 ? start: end;

				// height offset
				float hw = linewidth * 0.5;
				worldPos.xyz += position.x < 0.0 ? hw * worldUp : - hw * worldUp;

				// don't extend the line if we're rendering dashes because we
				// won't be rendering the endcaps
				#ifndef USE_DASH

					// cap extension
					worldPos.xyz += position.y < 0.5 ? - hw * worldDir : hw * worldDir;

					// add width to the box
					worldPos.xyz += worldFwd * hw;

					// endcaps
					if ( position.y > 1.0 || position.y < 0.0 ) {

						worldPos.xyz -= worldFwd * 2.0 * hw;

					}

				#endif

				// project the worldpos
				vec4 clip = projectionMatrix * worldPos;

				// shift the depth of the projected points so the line
				// segments overlap neatly
				vec3 clipPose = ( position.y < 0.5 ) ? ndcStart : ndcEnd;
				clip.z = clipPose.z * clip.w;

			#else

				vec2 offset = vec2( dir.y, - dir.x );
				// undo aspect ratio adjustment
				dir.x /= aspect;
				offset.x /= aspect;

				// sign flip
				if ( position.x < 0.0 ) offset *= - 1.0;

				// endcaps
				if ( position.y < 0.0 ) {

					offset += - dir;

				} else if ( position.y > 1.0 ) {

					offset += dir;

				}

				// adjust for linewidth
				offset *= linewidth;

				// adjust for clip-space to screen-space conversion // maybe resolution should be based on viewport ...
				offset /= resolution.y;

				// select end
				vec4 clip = ( position.y < 0.5 ) ? clipStart : clipEnd;

				// back to clip space
				offset *= clip.w;

				clip.xy += offset;

			#endif

			gl_Position = clip;

			vec4 mvPosition = ( position.y < 0.5 ) ? start : end; // this is an approximation

			#include <logdepthbuf_vertex>
			#include <clipping_planes_vertex>
			#include <fog_vertex>

		}
		`,fragmentShader:`
		uniform vec3 diffuse;
		uniform float opacity;
		uniform float linewidth;

		#ifdef USE_DASH

			uniform float dashOffset;
			uniform float dashSize;
			uniform float gapSize;

		#endif

		varying float vLineDistance;

		#ifdef WORLD_UNITS

			varying vec4 worldPos;
			varying vec3 worldStart;
			varying vec3 worldEnd;

			#ifdef USE_DASH

				varying vec2 vUv;

			#endif

		#else

			varying vec2 vUv;

		#endif

		#include <common>
		#include <color_pars_fragment>
		#include <fog_pars_fragment>
		#include <logdepthbuf_pars_fragment>
		#include <clipping_planes_pars_fragment>

		vec2 closestLineToLine(vec3 p1, vec3 p2, vec3 p3, vec3 p4) {

			float mua;
			float mub;

			vec3 p13 = p1 - p3;
			vec3 p43 = p4 - p3;

			vec3 p21 = p2 - p1;

			float d1343 = dot( p13, p43 );
			float d4321 = dot( p43, p21 );
			float d1321 = dot( p13, p21 );
			float d4343 = dot( p43, p43 );
			float d2121 = dot( p21, p21 );

			float denom = d2121 * d4343 - d4321 * d4321;

			float numer = d1343 * d4321 - d1321 * d4343;

			mua = numer / denom;
			mua = clamp( mua, 0.0, 1.0 );
			mub = ( d1343 + d4321 * ( mua ) ) / d4343;
			mub = clamp( mub, 0.0, 1.0 );

			return vec2( mua, mub );

		}

		void main() {

			float alpha = opacity;
			vec4 diffuseColor = vec4( diffuse, alpha );

			#include <clipping_planes_fragment>

			#ifdef USE_DASH

				if ( vUv.y < - 1.0 || vUv.y > 1.0 ) discard; // discard endcaps

				if ( mod( vLineDistance + dashOffset, dashSize + gapSize ) > dashSize ) discard; // todo - FIX

			#endif

			#ifdef WORLD_UNITS

				// Find the closest points on the view ray and the line segment
				vec3 rayEnd = normalize( worldPos.xyz ) * 1e5;
				vec3 lineDir = worldEnd - worldStart;
				vec2 params = closestLineToLine( worldStart, worldEnd, vec3( 0.0, 0.0, 0.0 ), rayEnd );

				vec3 p1 = worldStart + lineDir * params.x;
				vec3 p2 = rayEnd * params.y;
				vec3 delta = p1 - p2;
				float len = length( delta );
				float norm = len / linewidth;

				#ifndef USE_DASH

					#ifdef USE_ALPHA_TO_COVERAGE

						float dnorm = fwidth( norm );
						alpha = 1.0 - smoothstep( 0.5 - dnorm, 0.5 + dnorm, norm );

					#else

						if ( norm > 0.5 ) {

							discard;

						}

					#endif

				#endif

			#else

				#ifdef USE_ALPHA_TO_COVERAGE

					// artifacts appear on some hardware if a derivative is taken within a conditional
					float a = vUv.x;
					float b = ( vUv.y > 0.0 ) ? vUv.y - 1.0 : vUv.y + 1.0;
					float len2 = a * a + b * b;
					float dlen = fwidth( len2 );

					if ( abs( vUv.y ) > 1.0 ) {

						alpha = 1.0 - smoothstep( 1.0 - dlen, 1.0 + dlen, len2 );

					}

				#else

					if ( abs( vUv.y ) > 1.0 ) {

						float a = vUv.x;
						float b = ( vUv.y > 0.0 ) ? vUv.y - 1.0 : vUv.y + 1.0;
						float len2 = a * a + b * b;

						if ( len2 > 1.0 ) discard;

					}

				#endif

			#endif

			#include <logdepthbuf_fragment>
			#include <color_fragment>

			gl_FragColor = vec4( diffuseColor.rgb, alpha );

			#include <tonemapping_fragment>
			#include <colorspace_fragment>
			#include <fog_fragment>
			#include <premultiplied_alpha_fragment>

		}
		`};var k=class extends r{constructor(e){super({type:`LineMaterial`,uniforms:g.clone(v.line.uniforms),vertexShader:v.line.vertexShader,fragmentShader:v.line.fragmentShader,clipping:!0}),this.isLineMaterial=!0,this.setValues(e)}get color(){return this.uniforms.diffuse.value}set color(e){this.uniforms.diffuse.value=e}get worldUnits(){return`WORLD_UNITS`in this.defines}set worldUnits(e){e===!0!==this.worldUnits&&(this.needsUpdate=!0),e===!0?this.defines.WORLD_UNITS=``:delete this.defines.WORLD_UNITS}get linewidth(){return this.uniforms.linewidth.value}set linewidth(e){this.uniforms.linewidth&&(this.uniforms.linewidth.value=e)}get dashed(){return`USE_DASH`in this.defines}set dashed(e){e===!0!==this.dashed&&(this.needsUpdate=!0),e===!0?this.defines.USE_DASH=``:delete this.defines.USE_DASH}get dashScale(){return this.uniforms.dashScale.value}set dashScale(e){this.uniforms.dashScale.value=e}get dashSize(){return this.uniforms.dashSize.value}set dashSize(e){this.uniforms.dashSize.value=e}get dashOffset(){return this.uniforms.dashOffset.value}set dashOffset(e){this.uniforms.dashOffset.value=e}get gapSize(){return this.uniforms.gapSize.value}set gapSize(e){this.uniforms.gapSize.value=e}get opacity(){return this.uniforms.opacity.value}set opacity(e){this.uniforms&&(this.uniforms.opacity.value=e)}get resolution(){return this.uniforms.resolution.value}set resolution(e){this.uniforms.resolution.value.copy(e)}get alphaToCoverage(){return`USE_ALPHA_TO_COVERAGE`in this.defines}set alphaToCoverage(e){this.defines&&(e===!0!==this.alphaToCoverage&&(this.needsUpdate=!0),e===!0?this.defines.USE_ALPHA_TO_COVERAGE=``:delete this.defines.USE_ALPHA_TO_COVERAGE)}},A=new x,ge=new m,_e=new m,j=new x,M=new x,N=new x,P=new m,F=new E,I=new u,ve=new m,L=new S,R=new l,z=new x,B,V;function ye(e,t,n){return z.set(0,0,-t,1).applyMatrix4(e.projectionMatrix),z.multiplyScalar(1/z.w),z.x=V/n.width,z.y=V/n.height,z.applyMatrix4(e.projectionMatrixInverse),z.multiplyScalar(1/z.w),Math.abs(Math.max(z.x,z.y))}function be(e,t){let n=e.matrixWorld,r=e.geometry,i=r.attributes.instanceStart,a=r.attributes.instanceEnd,o=Math.min(r.instanceCount,i.count);for(let r=0,s=o;r<s;r++){I.start.fromBufferAttribute(i,r),I.end.fromBufferAttribute(a,r),I.applyMatrix4(n);let o=new m,s=new m;B.distanceSqToSegment(I.start,I.end,s,o),s.distanceTo(o)<V*.5&&t.push({point:s,pointOnLine:o,distance:B.origin.distanceTo(s),object:e,face:null,faceIndex:r,uv:null,uv1:null})}}function xe(e,t,n){let r=t.projectionMatrix,i=e.material.resolution,a=e.matrixWorld,o=e.geometry,s=o.attributes.instanceStart,c=o.attributes.instanceEnd,l=Math.min(o.instanceCount,s.count),u=-t.near;B.at(1,N),N.w=1,N.applyMatrix4(t.matrixWorldInverse),N.applyMatrix4(r),N.multiplyScalar(1/N.w),N.x*=i.x/2,N.y*=i.y/2,N.z=0,P.copy(N),F.multiplyMatrices(t.matrixWorldInverse,a);for(let t=0,o=l;t<o;t++){if(j.fromBufferAttribute(s,t),M.fromBufferAttribute(c,t),j.w=1,M.w=1,j.applyMatrix4(F),M.applyMatrix4(F),j.z>u&&M.z>u)continue;if(j.z>u){let e=j.z-M.z,t=(j.z-u)/e;j.lerp(M,t)}else if(M.z>u){let e=M.z-j.z,t=(M.z-u)/e;M.lerp(j,t)}j.applyMatrix4(r),M.applyMatrix4(r),j.multiplyScalar(1/j.w),M.multiplyScalar(1/M.w),j.x*=i.x/2,j.y*=i.y/2,M.x*=i.x/2,M.y*=i.y/2,I.start.copy(j),I.start.z=0,I.end.copy(M),I.end.z=0;let o=I.closestPointToPointParameter(P,!0);I.at(o,ve);let l=ie.lerp(j.z,M.z,o),d=l>=-1&&l<=1,f=P.distanceTo(ve)<V*.5;if(d&&f){I.start.fromBufferAttribute(s,t),I.end.fromBufferAttribute(c,t),I.start.applyMatrix4(a),I.end.applyMatrix4(a);let r=new m,i=new m;B.distanceSqToSegment(I.start,I.end,i,r),n.push({point:i,pointOnLine:r,distance:B.origin.distanceTo(i),object:e,face:null,faceIndex:t,uv:null,uv1:null})}}}var Se=class extends C{constructor(e=new he,t=new k({color:Math.random()*16777215})){super(e,t),this.isLineSegments2=!0,this.type=`LineSegments2`}computeLineDistances(){let e=this.geometry,t=e.attributes.instanceStart,n=e.attributes.instanceEnd,r=new Float32Array(2*t.count);for(let e=0,i=0,a=t.count;e<a;e++,i+=2)ge.fromBufferAttribute(t,e),_e.fromBufferAttribute(n,e),r[i]=i===0?0:r[i-1],r[i+1]=r[i]+ge.distanceTo(_e);let i=new _(r,2,1);return e.setAttribute(`instanceDistanceStart`,new f(i,1,0)),e.setAttribute(`instanceDistanceEnd`,new f(i,1,1)),this}raycast(e,t){let n=this.material.worldUnits,r=e.camera;if(r===null&&!n&&console.error(`LineSegments2: "Raycaster.camera" needs to be set in order to raycast against LineSegments2 while worldUnits is set to false.`),n===!1&&(this.material.resolution.x===0||this.material.resolution.y===0))return;let i=e.params.Line2===void 0?0:e.params.Line2.threshold||0;B=e.ray;let a=this.matrixWorld,o=this.geometry,s=this.material;V=s.linewidth+i,o.boundingSphere===null&&o.computeBoundingSphere(),R.copy(o.boundingSphere).applyMatrix4(a);let c;if(c=n?V*.5:ye(r,Math.max(r.near,R.distanceToPoint(B.origin)),s.resolution),R.radius+=c,B.intersectsSphere(R)===!1)return;o.boundingBox===null&&o.computeBoundingBox(),L.copy(o.boundingBox).applyMatrix4(a);let l;l=n?V*.5:ye(r,Math.max(r.near,L.distanceToPoint(B.origin)),s.resolution),L.expandByScalar(l),B.intersectsBox(L)!==!1&&(n?be(this,t):xe(this,r,t))}onBeforeRender(e){let t=this.material.uniforms;t&&t.resolution&&(e.getViewport(A),this.material.uniforms.resolution.value.set(A.z,A.w))}},Ce=class extends he{constructor(){super(),this.isLineGeometry=!0,this.type=`LineGeometry`}setPositions(e){let t=e.length-3,n=new Float32Array(2*t);for(let r=0;r<t;r+=3)n[2*r]=e[r],n[2*r+1]=e[r+1],n[2*r+2]=e[r+2],n[2*r+3]=e[r+3],n[2*r+4]=e[r+4],n[2*r+5]=e[r+5];return super.setPositions(n),this}setColors(e){let t=e.length-3,n=new Float32Array(2*t);for(let r=0;r<t;r+=3)n[2*r]=e[r],n[2*r+1]=e[r+1],n[2*r+2]=e[r+2],n[2*r+3]=e[r+3],n[2*r+4]=e[r+4],n[2*r+5]=e[r+5];return super.setColors(n),this}setFromPoints(e){let t=e.length-1,n=new Float32Array(6*t);for(let r=0;r<t;r++)n[6*r]=e[r].x,n[6*r+1]=e[r].y,n[6*r+2]=e[r].z||0,n[6*r+3]=e[r+1].x,n[6*r+4]=e[r+1].y,n[6*r+5]=e[r+1].z||0;return super.setPositions(n),this}fromLine(e){let t=e.geometry;return this.setPositions(t.attributes.position.array),this}},we=class extends Se{constructor(e=new Ce,t=new k({color:Math.random()*16777215})){super(e,t),this.isLine2=!0,this.type=`Line2`}},H=Math.PI/180;function Te(e,t){t.wrap?e.grids[0]?.wrap?e.grids[0]=t:e.grids.unshift(t):e.grids.push(t)}function Ee(e,t,n){let r=new Uint16Array(t*n);for(let i=0,a=0;i<n;i++)for(let n=0;n<t;n++,a++){let o=e[a*4]<<8|e[a*4+1],s=o&1?-(o+1>>1):o>>1,c=n?r[a-1]:0,l=i?r[a-t]:0,u=n&&i?r[a-t-1]:0;r[a]=c+l-u+s}return r}var De=(e,t,n,r,i)=>t+.5*i*(n-e+i*(2*e-5*t+4*n-r+i*(3*(t-n)+r-e)));function Oe(e,t,n){let r=(t-e.lon)/e.d-.5,i=(e.lat-n)/e.d-.5,{w:a,h:o,data:s}=e;e.wrap&&(r=(r%a+a)%a);let c=Math.floor(r),l=Math.floor(i),u=r-c,d=i-l,f=t=>e.wrap?(t+a)%a:t<0?0:t>=a?a-1:t,p=e=>e<0?0:e>=o?o-1:e,m=f(c-1),h=f(c),g=f(c+1),ee=f(c+2),_=e=>{let t=p(e)*a;return De(s[t+m],s[t+h],s[t+g],s[t+ee],u)};return e.min+e.q*De(_(l-1),_(l),_(l+1),_(l+2),d)}var U={h:0,res:0};function ke(e,t,n){let r=e.grids[0];if(!r)return U.h=0,U.res=e.R*.12,U;U.h=Oe(r,t,n),U.res=r.d*H*e.R;for(let r=1;r<e.grids.length;r++){let i=e.grids[r],a=(t-i.lon)/(i.w*i.d),o=(i.lat-n)/(i.h*i.d);if(a<=0||a>=1||o<=0||o>=1)continue;let s=Math.min(1,Math.min(a,1-a,o,1-o)/.06),c=s*s*(3-2*s);U.h+=(Oe(i,t,n)-U.h)*c,U.res+=(i.d*H*e.R-U.res)*c}return U}var W=(e,t,n,r)=>{let i=Math.imul(e,374761393)^Math.imul(t,668265263)^Math.imul(n,607000170)^Math.imul(r,1274126177);return i=Math.imul(i^i>>>13,1274126177),i^=i>>>16,(i>>>0)/4294967296},G=(e,t)=>Array.from({length:e},()=>({x:NaN,y:0,z:0,s:0,v:new Float64Array(t)})),Ae=G(64,8),je=G(64,41);function K(e,t,n,r){let i=Math.floor(e),a=Math.floor(t),o=Math.floor(n),s=Ae[r&63],c=s.v;if(s.x!==i||s.y!==a||s.z!==o||s.s!==r){s.x=i,s.y=a,s.z=o,s.s=r;for(let e=0;e<8;e++)c[e]=W(i+(e&1),a+(e>>1&1),o+(e>>2),r)}let l=e-i,u=t-a,d=n-o;l=l*l*(3-2*l),u=u*u*(3-2*u),d=d*d*(3-2*d);let f=c[0]+(c[1]-c[0])*l,p=c[2]+(c[3]-c[2])*l,m=c[4]+(c[5]-c[4])*l,h=c[6]+(c[7]-c[6])*l,g=f+(p-f)*u;return(g+(m+(h-m)*u-g)*d)*2-1}function Me(e,t,n,r,i,a){let o=e/r,s=t/r,c=n/r,l=Math.floor(o-.5),u=Math.floor(s-.5),d=Math.floor(c-.5),f=je[i/31&63],p=f.v;if(f.x!==l||f.y!==u||f.z!==d||f.s!==i){f.x=l,f.y=u,f.z=d,f.s=i;let e=0;for(let t=0;t<2;t++)for(let n=0;n<2;n++)for(let r=0;r<2;r++){let o=l+t,s=u+n,c=d+r,f=W(o,s,c,i);if(f>a)continue;let m=f/a,h=1+e++*5;p[h]=o+.5+(W(o,s,c,i+1)-.5)*.3,p[h+1]=s+.5+(W(o,s,c,i+2)-.5)*.3,p[h+2]=c+.5+(W(o,s,c,i+3)-.5)*.3,p[h+3]=.16+.2*m*m,p[h+4]=.35+.65*W(o,s,c,i+4)}p[0]=e}let m=0;for(let e=0,t=1;e<p[0];e++,t+=5){let e=o-p[t],n=s-p[t+1],i=c-p[t+2],a=p[t+3],l=e*e+n*n+i*i;if(l>3.61*a*a)continue;let u=Math.sqrt(l)/a;m+=(u<1?(u*u-1)*.34+.07*u*u:.07*Math.max(0,1-(u-1)/.9)**2)*a*r*p[t+4]}return m}function q(e,t,n,r){let i=ke(e,t,n),a=n*H,o=t*H,s=Math.cos(a),c=e.R,l=c*s*Math.sin(o),u=c*Math.sin(a),d=c*s*Math.cos(o),f=i.h,p=0,m=0;if(e.clouds){let t=c*.0042,n=c*.16,i=e.seed,a=K(l/(c*.09),u/(c*.03),d/(c*.09),i+90)*c*.02;for(;n>r*2&&n>60;){let e=n>c*.006?2.6:1.3,o=K((l+a)/n,(u*e+a)/n,(d-a)/n,i++),s=(1-Math.abs(o))**2-.45;f+=s*t,n>r*6&&(p+=o*.5,m+=.5),t*=.56,n*=.47}return m&&p/m,f}let h=Ne(e,l,u,d);return J.h=f,J.t=0,J.tw=0,Pe(e,l,u,d,i.res,r,h,0,0,0),f=J.h+Fe(e,l,u,d,r),p=J.t,m=J.tw,m&&p/m,f}var Ne=(e,t,n,r)=>.55+.45*K(t/(e.R*.05),n/(e.R*.05),r/(e.R*.05),e.seed+7),J={h:0,t:0,tw:0};function Pe(e,t,n,r,i,a,o,s,c,l){let u=e.R*.21,d=e.seed;for(;u>a*2&&u>.35;u*=.46,d++){let a=(i*2.1-u)/(i*1.1);if(!(a<=0)){if(a>1&&(a=1),!s||s===1==u>=c){let i=K(t/u,n/u,r/u,d);J.h+=(d&1?i:(1-Math.abs(i))*1.3-.65)*a*u*e.rough*(.03+.1/(1+u/420))*(u<24?.34+.66*u/24:1)*o,u<4e3&&(J.t+=i*a,J.tw+=1.4*a)}e.craters&&u<i&&u>3&&(!s||s===1==u>=l)&&(J.h+=a*Me(t,n,r,u*1.9,d*31,.42*e.craters))}}}function Fe(e,t,n,r,i){let a=Math.min(1,(13-i)/7);if(!e.dunes||a<=0)return 0;let o=e.seed+60,s=K(t/900,n/900,r/900,o)*3.2,c=Math.max(0,K(t/2600,n/2600,r/2600,o+1)+e.dunes-.45);if(c<=0)return 0;let l=(t*.6+r*.35+n*.72)/74+s,u=l-Math.floor(l);return a*Math.min(1,c*3)*4.2*(u<.72?u/.72:(1-u)/.28)}var Y=Math.PI/180,X=(e,t)=>{let n=Math.cos(t*Y);return[n*Math.sin(e*Y),Math.sin(t*Y),n*Math.cos(e*Y)]},Ie=`
  uniform vec3 uSun, uCamUp, uBeta, uAirCol; uniform float uRk, uAltk, uHk, uMie;
  vec4 air(vec3 rd, float tmax, int n){
    if (uHk <= 0.0) return vec4(0.0);
    float r = uRk + uAltk, mu = dot(uCamUp, rd), top = uHk * 8.0, t0 = 0.0, b = r * mu, c = (uAltk - top) * (r + uRk + top), dsc = b * b - c;
    if (dsc <= 0.0) return vec4(0.0);
    float s = sqrt(dsc), t1 = -b + s; if (t1 <= 0.0) return vec4(0.0);
    if (uAltk > top) t0 = max(0.0, -b - s);
    t1 = min(t1, tmax); if (t1 <= t0) return vec4(0.0);
    vec3 L = vec3(0.0), T = vec3(1.0); float od = 0.0, g = dot(rd, uSun);
    for (int i = 0; i < 12; i++) {
      if (i >= n) break;
      float a = float(i) / float(n), e = float(i + 1) / float(n); a *= a; e *= e;
      if (t0 > 0.0) { a = float(i) / float(n); e = float(i + 1) / float(n); }
      float ta = mix(t0, t1, a), tb = mix(t0, t1, e), t = 0.5 * (ta + tb), dt = tb - ta;
      float q = 2.0 * r * t * mu + t * t, alt = uAltk + q / (sqrt(max(r * r + q, 0.0)) + r), d = exp(-max(alt, 0.0) / uHk) * dt;
      float el = dot(normalize(uCamUp + rd * (t / r)), uSun);
      vec3 low = exp(-uBeta * uHk * 0.9 / max(el + 0.12, 0.035) * exp(-max(alt, 0.0) / uHk));
      od += d; T = exp(-uBeta * od);
      L += T * d * low * smoothstep(-0.16, 0.06, el);
    }
    float ph = 0.75 * (1.0 + g * g) + uMie * 0.35 * pow(max(g, 0.0), 6.0) + uMie * 2.2 * pow(max(g, 0.0), 90.0);
    vec3 col = L * uBeta * uAirCol * ph;
    return vec4(col, 1.0 - dot(T, vec3(0.3333)));
  }`,Le=`vec3 tone(vec3 c){ c *= 0.92; c = (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14); return pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2)); }`,Re=()=>({uSun:{value:new m(0,0,1)},uCamUp:{value:new m(0,1,0)},uBeta:{value:new m},uAirCol:{value:new m},uRk:{value:1},uAltk:{value:1},uHk:{value:0},uMie:{value:0}}),ze=`
  attribute vec4 pos4, up4; uniform float uEx; uniform vec4 uRect; varying vec3 vP, vUp, vQ; varying vec2 vUv, vG; varying float vH; uniform vec3 uOff;
  void main(){
    vec3 p = pos4.xyz + up4.xyz * pos4.w * (uEx - 1.0); vUp = up4.xyz; vQ = uOff + pos4.xyz; vUv = uv; vG = uRect.xy + uv * uRect.zw; vH = pos4.w;
    vec4 w = modelMatrix * vec4(p, 1.0); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w;
  }`,Be=`
  precision highp float;
  uniform sampler2D uMap, uTile, uSlope, uNight; uniform vec4 uTileR; uniform sampler2D uWas; uniform vec4 uWasR; uniform float uNew; uniform float uHasTile, uEx, uLook, uLo, uHi, uClose, uTime, uKind, uGrid, uBright; uniform vec3 uDust, uRock;
  varying vec3 vP, vUp, vQ; varying vec2 vUv, vG; varying float vH; uniform float uSoil, uGain;
  ${Ie}
  // Soil grain: one gravel picture that repeats within 64 m, so it lines up from one square to the next.
  uniform sampler2D uGrit;
  // Laid flat on whichever axis the land here faces most.
  uniform float uAxis;
  vec2 flat2(vec3 p){ return uAxis < .5 ? p.zy : uAxis < 1.5 ? p.xz : p.xy; }
  vec3 lean(vec4 g){ vec2 q = g.rg - .5; return uAxis < .5 ? vec3(0., q.y, q.x) : uAxis < 1.5 ? vec3(q.x, 0., q.y) : vec3(q.x, q.y, 0.); }
  ${Le}
  vec3 ramp(float t){ t = clamp(t, 0.0, 1.0);
    vec3 a = vec3(.09,.12,.36), b = vec3(.10,.42,.62), c = vec3(.30,.62,.42), d = vec3(.88,.78,.38), e = vec3(.80,.38,.18), f = vec3(.97,.94,.92);
    return t < .2 ? mix(a,b,t*5.) : t < .4 ? mix(b,c,(t-.2)*5.) : t < .6 ? mix(c,d,(t-.4)*5.) : t < .8 ? mix(d,e,(t-.6)*5.) : mix(e,f,(t-.8)*5.); }
  float hsh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float ns(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(hsh(i), hsh(i+vec2(1,0)), f.x), mix(hsh(i+vec2(0,1)), hsh(i+vec2(1,1)), f.x), f.y); }
  void main(){
    vec3 up = normalize(vUp), E = normalize(cross(vec3(0.0, 1.0, 0.0), up) + 1e-7), Nn = cross(up, E), V = normalize(-vP);
    vec4 s = texture2D(uSlope, (vec2(vUv.x, 1.0 - vUv.y) * 128.0 + 0.5) / 129.0); vec3 n = vec3((s.rg - 0.5) * 2.0, 0.0); n.z = sqrt(max(0.02, 1.0 - dot(n.xy, n.xy))); n.xy *= uEx; n = normalize(n);
    if (uKind > 0.5) n = normalize(vec3(n.xy * uClose * uClose, n.z));
    vec3 N = normalize(E * n.x + Nn * n.y + up * n.z);
    vec2 g = vG; g.x = g.x - floor(g.x);
    // Longitude wraps, so tell the sampler the true step or it draws a seam.
    vec2 g1 = dFdx(vG), g2 = dFdy(vG); vec3 alb = uHasTile < 1.0 ? pow(textureGrad(uMap, g, g1, g2).rgb, vec3(2.2)) * uGain : vec3(0.0);
if (uHasTile > 0.0) {
      vec3 ph = texture2D(uTile, uTileR.xy + vUv * uTileR.zw).rgb;
      if (uNew < 1.0) ph = mix(texture2D(uWas, uWasR.xy + vUv * uWasR.zw).rgb, ph, uNew);
      alb = mix(alb, pow(ph, vec3(2.2)) * uBright, uHasTile);
    }
    float var = (s.b - 0.5) * 2.0, steep = 1.0 - n.z, dist = length(vP);
    if (uKind > 1.5) {   // the Sun
      float a = ns(vG * vec2(900., 450.) + uTime * .05), b = ns(vG * vec2(260., 130.) - uTime * .02);
      vec3 c = mix(vec3(1.0, .22, .02), vec3(1.0, .86, .42), clamp(dot(alb, vec3(.4)) * 1.15 + (a - .5) * .35 + (b - .5) * .3 + var * .25, 0., 1.));
      float mu = max(dot(up, V), 0.0); gl_FragColor = vec4(tone(c * c * (.18 + 1.15 * mu)), 1.0); return;
    }
    if (uKind < 0.5 && uSoil > 0.5 && dist < 600.0) {
      vec2 gp = flat2(vQ); float k = 1.0 - smoothstep(150.0, 600.0, dist), kb = 1.0 - smoothstep(50.0, 200.0, dist), k2 = 1.0 - smoothstep(25.0, 90.0, dist);
      vec4 a = texture2D(uGrit, gp / 32.0), b = texture2D(uGrit, gp.yx / 8.0), c = k2 > 0.0 ? texture2D(uGrit, gp / 2.0) : vec4(.5);
      vec3 q = lean(a) * .5 * k + lean(b.grba) * .8 * kb + lean(c) * 1.5 * k2; q -= N * dot(q, N);
      N = normalize(N + q); alb *= 1.0 + (a.b - .5) * .55 * k + (b.b - .5) * .6 * kb + (c.b - .5) * 1.0 * k2;
    }
    if (uKind < 0.5) {
      // Closer in than any photo reaches: grain, bare rock on the steep bits, dust in the hollows.
      alb *= 1.0 + var * mix(0.10, 0.34, uClose);
      alb = mix(alb, alb * uRock, smoothstep(0.12, 0.42, steep) * 0.75 * uClose);
      alb = mix(alb, alb * uDust, smoothstep(0.72, 0.95, s.a) * 0.35 * uClose);
    } else alb *= 1.0 + var * 0.2 * uClose * uClose;
    if (uLook > 0.5) alb = pow(ramp((vH - uLo) / (uHi - uLo)), vec3(2.2)) * (0.85 + var * .1);
    float nl = dot(N, uSun), nv = max(dot(N, V), 0.05), day = smoothstep(-0.10, 0.12, dot(up, uSun)), lit;
    // Dusty ground throws light straight back, so a full Moon looks flat and bright to its edge.
    if (uKind > 0.5) lit = smoothstep(-0.35, 1.0, nl) * 1.05; else lit = mix(max(nl, 0.0), 1.9 * max(nl, 0.0) / (max(nl, 0.0) + nv + 0.12), 0.45);
    lit *= smoothstep(-0.03, 0.05, dot(up, uSun) + 0.02);
    float shade = mix(1.0, clamp(s.a * 1.15, 0.45, 1.12), uKind > 0.5 ? 0.35 * uClose * uClose : 0.75);
    vec3 sky = uHk > 0.0 ? uAirCol * (uBeta * uHk) * 0.55 * day : vec3(0.0);
    vec3 sunC = uHk > 0.0 ? exp(-uBeta * uHk * 0.7 / max(dot(up, uSun) + 0.12, 0.05)) : vec3(1.0);
    vec3 c = alb * shade * (sunC * lit * 1.75 + sky * (0.42 + 0.5 * dot(N, up)) + vec3(0.016, 0.020, 0.032) + (uHk > 0.0 ? uAirCol * 0.045 * day : vec3(0.0)));
    #ifdef CITY
      c += pow(texture2D(uNight, g).rgb, vec3(1.6)) * vec3(1.0, .82, .5) * (1.0 - day) * 1.6;
      float water = smoothstep(1.0, -40.0, vH) * (1.0 - uLook); vec3 H2 = normalize(uSun + V); c = mix(c, c * .75 + vec3(1.0, .93, .8) * pow(max(dot(up, H2), 0.0), 160.0) * 1.6 * day, water);
    #endif
    if (uGrid > 0.5) { vec2 gl = abs(fract(vG * vec2(36., 18.) + .5) - .5) / fwidth(vG * vec2(36., 18.)); c = mix(c, vec3(1.0, .72, .3), (1.0 - min(min(gl.x, gl.y), 1.0)) * .35); }
    // On a gas giant the haze belongs to the planet, not to each cloud top.
    vec4 a = air(-V, (uKind > 0.5 ? dist + vH / max(dot(up, V), 0.2) : dist) * 0.001, dist < 3000.0 ? 1 : dist < 60000.0 ? 3 : 6);
    c = c * (1.0 - a.a) + a.rgb;
    gl_FragColor = vec4(tone(c), 1.0);
  }`,Z=null,Ve=()=>{if(Z)return Z;let e=new Float32Array(65536),t=new Float32Array(65536),n=7,r=()=>(n=n*16807%2147483647)/2147483647;for(let[n,i]of[[4,.5],[8,.42],[16,.32],[32,.24],[64,.2],[128,.16]]){let a=Float32Array.from({length:n*n},r),o=n/256;for(let r=0;r<256;r++)for(let s=0;s<256;s++){let c=s*o,l=r*o,u=Math.floor(c),d=Math.floor(l),f=c-u,p=l-d;f=f*f*(3-2*f),p=p*p*(3-2*p);let m=(e,t)=>a[t%n*n+e%n],h=(m(u,d)*(1-f)+m(u+1,d)*f)*(1-p)+(m(u,d+1)*(1-f)+m(u+1,d+1)*f)*p-.5;e[r*256+s]+=h*i*26/Math.sqrt(n),t[r*256+s]+=h*i}}for(let n=0;n<420;n++){let n=r()*256,i=r()*256,a=1.3+5.5*r()**5,o=(r()-.6)*.5,s=.7+r()*.6,c=Math.ceil(a*1.5);for(let r=-c;r<=c;r++)for(let l=-c;l<=c;l++){let c=Math.hypot(l*s,r/s)/a;if(c>=1)continue;let u=(Math.floor(i+r)+256)%256*256+(Math.floor(n+l)+256)%256,d=Math.sqrt(1-c*c);e[u]+=d*a*.55,t[u]+=o*Math.min(1,d*2)}}let i=new Uint8Array(262144),a=e=>Math.max(0,Math.min(255,Math.round(e)));for(let n=0;n<256;n++)for(let r=0;r<256;r++){let o=n*256+r,s=(t,n)=>e[(n+256)%256*256+(t+256)%256];i[o*4]=a(127.5-(s(r+1,n)-s(r-1,n))*46),i[o*4+1]=a(127.5-(s(r,n+1)-s(r,n-1))*46),i[o*4+2]=a(127.5+t[o]*150),i[o*4+3]=255}let o=new D(i,256,256);return o.wrapS=o.wrapT=c,o.magFilter=h,o.minFilter=oe,o.generateMipmaps=!0,o.anisotropy=2,o.needsUpdate=!0,Z=o},He=(e,t,n)=>{let r=new D(new Uint8Array([e,t,n,255]),1,1);return r.needsUpdate=!0,r},Ue=async(e,t)=>{if(typeof createImageBitmap>`u`)return new b().loadAsync(e);let n=await fe(e);if(t?.aborted)throw Error(`closed`);let r=new d(await createImageBitmap(n,{imageOrientation:`flipY`,premultiplyAlpha:`none`,colorSpaceConversion:`none`}));return pe(e),r.flipY=!1,r.needsUpdate=!0,r},We=async e=>{let t=new Image;t.src=e,await t.decode();let n=document.createElement(`canvas`);n.width=t.naturalWidth,n.height=t.naturalHeight;let r=n.getContext(`2d`,{willReadFrequently:!0});return r.drawImage(t,0,0),r.getImageData(0,0,n.width,n.height).data},Ge=class{w;phone;maxAniso;scene=new ae;ground;air=Re();look=0;ex=1;gridOn=!1;live=!0;tiles={got:0,bad:0};busy=0;roots;nodes=new Map;pics=new Map;workers=[];load=[];gen=1;frame=0;map;night=null;index;uvA;mat;white=He(255,255,255);frustum=new s;want=[];routeCb=new Map;maxZ;picQ=0;sphere=new l;dead=!1;constructor(e,t,n){this.w=e,this.phone=t,this.maxAniso=n,this.ground={R:e.R,rough:e.rough,craters:e.craters,dunes:e.dunes??0,clouds:e.kind===`gas`||e.kind===`star`,seed:e.id.length*97+e.id.charCodeAt(0),grids:[]},e.kind===`star`&&(this.ground.clouds=!0),this.maxZ=Math.max(4,Math.round(Math.log2(Math.PI*e.R/(e.kind===`rock`?30:6e3)))),this.map=He(...e.tone);let i=[],a=[];for(let e=0;e<33;e++)for(let t=0;t<33;t++)a.push(t/32,1-e/32);for(let e=0;e<33;e++)a.push(e/32,1);for(let e=0;e<33;e++)a.push(e/32,0);for(let e=0;e<33;e++)a.push(0,1-e/32);for(let e=0;e<33;e++)a.push(1,1-e/32);for(let e=0;e<32;e++)for(let t=0;t<32;t++){let n=e*33+t,r=n+33;i.push(n,r,n+1,n+1,r,r+1)}let o=1089;for(let e=0;e<32;e++){i.push(e,e+1,o+e,e+1,o+e+1,o+e);let t=1056+e,n=1122+e;i.push(t,n,t+1,t+1,n,n+1);let r=e*33,a=1155+e;i.push(r,a,r+33,r+33,a,a+1);let s=e*33+32,c=1188+e;i.push(s,s+33,c,s+33,c+1,c)}this.index=new w(new Uint16Array(i),1),this.uvA=new w(new Float32Array(a),2),this.mat=new r({vertexShader:ze,fragmentShader:Be,side:2,defines:e.id===`earth`?{CITY:1}:{}});let s=e.air;s&&(this.air.uHk.value=s.h,this.air.uBeta.value.set(...s.tau).divideScalar(s.h),this.air.uAirCol.value.set(...s.col),this.air.uMie.value=s.mie),this.air.uRk.value=e.R/1e3,this.shared={uGrit:{value:Ve()},uMap:{value:this.map},uNight:{value:this.white},uEx:{value:1},uLook:{value:0},uLo:{value:e.span[0]},uHi:{value:e.span[1]},uTime:{value:0},uKind:{value:e.kind===`star`?2:+(e.kind===`gas`)},uGrid:{value:0},uGain:{value:e.gain??1},uBright:{value:(e.live?.bright??1)*(e.gain??1)},uDust:{value:new m(...e.dust??[1.12,1.1,1.06])},uRock:{value:new m(...e.rock??[.7,.68,.7])},...this.air},this.roots=[this.node(0,0,0),this.node(0,1,0)];let c=Math.min(t?4:6,Math.max(2,(navigator.hardwareConcurrency||4)-2));for(let e=0;e<c;e++){let t=new Worker(new URL(``+new URL(`terrain.worker-BM5bXcJE.js`,import.meta.url).href,``+import.meta.url),{type:`module`});t.onmessage=t=>{this.dead||(t.data.t===`loaded`?(this.fileCb.get(t.data.id)?.(t.data.data),this.fileCb.delete(t.data.id)):t.data.t===`route`?(this.routeCb.get(t.data.id)?.(t.data.route),this.routeCb.delete(t.data.id)):(this.load[e]--,this.take(t.data),this.pump()))},t.postMessage({t:`world`,ground:this.ground}),this.workers.push(t),this.load.push(0)}}shared;async start(e){let t=this.w,n=!this.phone&&t.big,r=t=>Ue(e+t,this.stop.signal).then(e=>(e.wrapS=c,e.anisotropy=Math.min(8,this.maxAniso),e.generateMipmaps=!0,e)),i=e=>{if(this.dead)return e.dispose();let t=this.map;this.shared.uMap.value=this.map=e,t.dispose()},a=(t,n)=>this.addGrid(e+n,{...t,lon:-180,lat:90,d:360/t.w,wrap:!0,ppd:t.w/360});await Promise.all([r(`${t.id}-s.webp`).then(i),t.s?a(t.s,`${t.id}-hs.webp`):null]),this.sharp=Promise.all([r(`${t.map??t.id}.webp`).then(i),t.h?a(t.h,`${t.id}-h.webp`):null]).then(()=>{},()=>{}),(async()=>{let e=()=>new Promise(e=>setTimeout(e,250));if(await this.sharp,!this.dead&&(t.id===`earth`&&!this.dead&&(this.shared.uNight.value=this.night=await r(`earth-night.webp`)),n)){for(;!this.dead&&(this.alt>t.R*.5||this.live&&this.tiles.got>0||t.live&&this.live&&this.tiles.bad<8);)await e();this.dead||i(await r(`${t.id}-8k.webp`))}})().catch(()=>{})}sharp=Promise.resolve();static files(e,t){return[`${e.id}-s.webp`,e.s&&`${e.id}-hs.webp`,`${e.map??e.id}.webp`,e.h&&`${e.id}-h.webp`].filter(e=>!!e).map(e=>t+e)}left=1;leftPics=0;leftRound=0;ease=1;alt=0xe8d4a51000;fileCb=new Map;fileId=0;stop=new AbortController;file(e,t,n){if(typeof OffscreenCanvas>`u`||typeof createImageBitmap>`u`)return We(e).then(e=>Ee(e,t,n));let r=++this.fileId;return fe(e).then(i=>new Promise((a,o)=>{if(pe(e),this.dead)return o(Error(`closed`));this.fileCb.set(r,t=>t?a(t):o(Error(e))),this.workers[r%this.workers.length].postMessage({t:`load`,id:r,blob:i,w:t,h:n})}))}sites=new Set;async near(e,t,n){await Promise.all((this.w.sites??[]).map(async r=>{let i=r.w/r.ppd,a=r.h/r.ppd;this.sites.has(r.id)||t<r.lon-.5||t>r.lon+i+.5||n>r.lat+.5||n<r.lat-a-.5||(this.sites.add(r.id),await this.addGrid(`${e}sites/${this.w.id}-${r.id}.webp`,{...r,d:1/r.ppd,wrap:!1}).catch(()=>this.sites.delete(r.id)),this.redo(r.lon,r.lat,i,a))}))}async addGrid(e,t){let n={min:t.min,q:t.q,w:t.w,h:t.h,lon:t.lon,lat:t.lat,d:t.d,wrap:t.wrap,ppd:t.ppd,data:await this.file(e,t.w,t.h)};if(!this.dead){Te(this.ground,n);for(let e of this.workers)e.postMessage({t:`grid`,grid:n});n.wrap&&this.redo(-180,90,360,180)}}redo(e,t,n,r){this.gen++;for(let i of this.nodes.values()){let a=180/2**i.z,o=-180+i.x*a,s=90-i.y*a;o<e+n&&o+a>e&&s>t-r&&s-a<t&&(i.asked=!1,i.since=this.gen,i.mesh?i.mesh.userData.old=!0:this.guess(i))}}height(e,t,n=.5){return q(this.ground,e,t,n)*this.ex}fine(e,t){let n=this.roots[e<0?0:1],r=0;for(;n&&(n.mesh&&this.frame-n.cut<2&&(r=n.z),n.kids);){let r=180/2**(n.z+1),i=Math.floor((e+180)/r)-n.x*2,a=Math.floor((90-t)/r)-n.y*2;n=n.kids[+(i>0)+(a>0?2:0)]}return r}surface(e,t){let n=this.roots[e<0?0:1],r=null;for(;n&&(n.mesh&&this.frame-n.cut<2&&(r=n),n.kids);){let r=180/2**(n.z+1),i=Math.floor((e+180)/r)-n.x*2,a=Math.floor((90-t)/r)-n.y*2;n=n.kids[+(i>0)+(a>0?2:0)]}if(!r)return this.height(e,t);let i=180/2**r.z,a=r.mesh.geometry.attributes.pos4.array,o=r.mesh.userData.c,s=Math.min(31.9999,Math.max(0,((e+180)/i-r.x)*32)),c=Math.min(31.9999,Math.max(0,((90-t)/i-r.y)*32)),l=Math.floor(s),u=Math.floor(c),d=s-l,f=c-u,p=(u*33+l)*4,m=p+132,h=d+f<=1,g=e=>h?a[p+e]*(1-d-f)+a[p+4+e]*d+a[m+e]*f:a[m+4+e]*(d+f-1)+a[p+4+e]*(1-f)+a[m+e]*(1-d);return Math.hypot(g(0)+o[0],g(1)+o[1],g(2)+o[2])-this.w.R+g(3)*(this.ex-1)}route(e,t,n){let r=Math.random();return new Promise(i=>{this.routeCb.set(r,i),this.workers[0].postMessage({t:`route`,id:r,a:e,b:t,how:n})})}node(e,t,n){let r=`${e}/${t}/${n}`,i=this.nodes.get(r);if(i)return i;let a=180/2**e,o=X(-180+(t+.5)*a,90-(n+.5)*a),s=this.w.R,c=a*Y*s,l={key:r,z:e,x:t,y:n,c:[o[0]*s,o[1]*s,o[2]*s],r:c*.72,size:c,mesh:null,asked:!1,seen:0,kids:null,lo:0,hi:0,since:this.gen,cut:-9,split:!1};return this.guess(l),this.nodes.set(r,l),l}guess(e){let t=180/2**e.z,n=-180+(e.x+.5)*t,r=90-(e.y+.5)*t,i=X(n,r),a=e.z>3?q(this.ground,n,r,e.size/4):0,o=this.w.R+a;e.c=[i[0]*o,i[1]*o,i[2]*o],e.r=e.size*.86,e.lo=e.hi=a}take(e){let t=this.nodes.get(e.key);if(!t)return;let n=new T;n.setAttribute(`pos4`,new w(new Float32Array(e.pos),4)),n.setAttribute(`up4`,new w(new Float32Array(e.up),4)),n.setAttribute(`uv`,this.uvA),n.setIndex(this.index);let r=new D(new Uint8Array(e.tex),129,129);r.magFilter=h,r.minFilter=oe,r.generateMipmaps=!0,r.anisotropy=this.phone?1:2,r.flipY=!1,r.offset.set(0,0),r.needsUpdate=!0;let i=180/2**t.z,a=this.mat.clone();a.uniforms={...this.shared,uSlope:{value:r},uTile:{value:this.white},uTileR:{value:new x(0,0,1,1)},uHasTile:{value:0},uWas:{value:this.white},uWasR:{value:new x(0,0,1,1)},uNew:{value:1},uOff:{value:new m(...e.c.map(e=>(e%64+64)%64))},uAxis:{value:(e=>e[0]>e[1]&&e[0]>e[2]?0:e[1]>e[2]?1:2)(e.c.map(Math.abs))},uSoil:{value:+(i*Y*this.w.R<5e3)},uClose:{value:Math.min(1,Math.max(0,(t.z-5)/5))},uRect:{value:new x(t.x*i/360,1-(t.y+1)*i/180,i/360,i/180)}};let o=new C(n,a);o.frustumCulled=!1,o.matrixAutoUpdate=!1,o.visible=!1,o.userData.c=e.c,o.userData.born=this.frame,t.mesh&&this.drop(t),t.mesh=o,t.c=e.c,t.r=e.r,t.lo=e.lo,t.hi=e.hi,e.gen<t.since&&(o.userData.old=!0),this.scene.add(o)}drop(e){let t=e.mesh;t&&(t.removeFromParent(),t.geometry.deleteAttribute(`uv`),t.geometry.setIndex(null),t.geometry.dispose(),t.material.uniforms.uSlope.value.dispose(),t.material.dispose(),e.mesh=null)}picture(e,t,n,r=!0){let i=this.w.live,a=n?e.mesh.material.uniforms:null;if(!i||!this.live||this.look||this.tiles.bad>=8){a&&(a.uHasTile.value=0);return}let o=t=>{let n=2**(e.z-t),r=`${t}/${Math.floor(e.y/n)}/${Math.floor(e.x/n)}`,i=this.pics.get(r);return i||this.pics.set(r,i={tex:null,state:0,seen:0,p:0}),i},s=(e,t)=>{e.seen=this.frame,e.state||(e.p=Math.max(e.p,t))},c=Math.min(e.z,i.z),l=null,u=-1;for(;c>=2;c--){let i=o(c);if(i.state!==3&&(u<0&&(u=c,s(i,t),n&&r&&i.state<2&&this.leftPics++),i.tex)){if(l=i,i.seen=this.frame,a){let t=e.mesh.userData,n=this.frame-(t.shown??-9)<3;if(a.uTile.value!==i.tex){let r=1/2**(e.z-c);t.photo&&n?(a.uWas.value=a.uTile.value,a.uWasR.value.copy(a.uTileR.value),a.uNew.value=0):a.uNew.value=1,t.photo=!0,a.uTile.value=i.tex,a.uTileR.value.set(e.x*r%1,1-e.y*r%1-r,r,r)}n||(a.uNew.value=1,a.uHasTile.value=1),a.uNew.value=Math.min(1,a.uNew.value+.05),a.uNew.value>=1&&(a.uWas.value=this.white)}break}}!l&&u>4&&s(o(Math.max(2,u-3)),t*30),a&&(a.uHasTile.value=l?Math.min(1,a.uHasTile.value+.06):0)}pump(){for(;this.want.length;){let e=0;for(let t=1;t<this.load.length;t++)this.load[t]<this.load[e]&&(e=t);if(this.load[e]>=3)return;let{n:t}=this.want.shift();t.asked||(t.asked=!0,this.load[e]++,this.workers[e].postMessage({t:`chunk`,key:t.key,gen:this.gen,z:t.z,x:t.x,y:t.y}))}}queue=[];more(){let e=this.phone?10:16;for(;this.picQ<e&&this.queue.length;){let[e,t]=this.queue.shift();t.state||this.fetchPic(e,t)}}order(){this.queue=this.tiles.bad<8?[...this.pics].filter(([,e])=>!e.state&&e.p>0).sort((e,t)=>t[1].p-e[1].p):[],this.more();for(let[e,t]of this.pics)t.state||(t.seen<this.frame?this.pics.delete(e):t.p=0)}fetchPic(e,t){this.picQ++,t.state=1;let n=new Image;n.crossOrigin=`anonymous`,n.src=this.w.live.url.replace(`{k}`,e),n.decode().then(()=>{if(this.picQ--,this.dead)return;this.more();let e=new d(n);e.anisotropy=this.phone?2:4,e.needsUpdate=!0,t.tex=e,t.state=2,this.tiles.got++,this.tiles.bad=0},()=>{if(this.picQ--,t.tries=(t.tries??0)+1,t.tries<3){t.state=1,setTimeout(()=>{t.state===1&&(t.state=0)},900*t.tries),this.dead||this.more();return}t.state=3,this.tiles.got||this.tiles.bad++,this.dead||this.more()})}update(e,t,n,r){this.frame++,this.alt=Math.hypot(...e)-this.w.R;let i=this.w.R,a=Math.hypot(...e),o=i+Math.min(0,this.w.span[0])*this.ex,s=Math.sqrt(Math.max(0,a*a-o*o))+Math.sqrt(Math.max(0,(i+this.w.span[1]*this.ex)**2-o*o));this.shared.uEx.value=this.ex,this.shared.uLook.value=this.look,this.shared.uGrid.value=+!!this.gridOn,this.shared.uTime.value+=n,this.shared.uTime.value=this.shared.uTime.value;for(let e of this.scene.children)e.userData.c&&(e.visible=!1);this.want.length=0,this.left=this.leftRound=0;let c=this.w.kind===`rock`&&Math.hypot(...e)-i<i*.12;if(this.scan(e,t,(this.phone?.52:.42)*this.ease*(r?1.7:1),s,1,!0,c&&!r),r){let e=Math.hypot(...r.cam);this.scan(r.cam,r.camera,this.phone?.52:.42,Math.sqrt(Math.max(0,e*e-o*o))+Math.sqrt(Math.max(0,(i+this.w.span[1]*this.ex)**2-o*o)),2,!1)}this.want.sort((e,t)=>t.p-e.p),this.pump(),this.busy=this.want.length+this.load.reduce((e,t)=>e+t,0),this.order(),this.frame%90==0&&this.tidy()}over(e){let t=Math.hypot(...e);return t-this.w.R-q(this.ground,Math.atan2(e[0],e[2])/Y,Math.asin(e[1]/t)/Y,200)}scan(e,t,n,r,i,a,o=!1){this.frustum.setFromProjectionMatrix(new E().multiplyMatrices(t.projectionMatrix,t.matrixWorldInverse));let s=t=>[t.c[0]-e[0],t.c[1]-e[1],t.c[2]-e[2]],c=[],l=e=>{let t=s(e),n=e.r+Math.max(Math.abs(e.lo),Math.abs(e.hi))*(this.ex-1);return Math.hypot(...t)-n>r?0:(this.sphere.center.set(...t),this.sphere.radius=n*1.02,this.frustum.intersectsSphere(this.sphere)?2:1)},u=(e,t)=>{e.asked||this.want.push({n:e,p:Math.min(t,40)*i*1.5**-e.z})},d=e=>!e.mesh||!!e.mesh.userData.old,f=Math.hypot(...e)-this.w.R<this.w.span[1]+3e3&&this.w.kind===`rock`&&this.over(e)<3e3,p=(e,t)=>{e.seen=this.frame;let r=s(e),i=Math.max(Math.hypot(...r)-e.size*.52,e.size*.02),m=e.size/i,h=m>(f?n*Math.min(1.6,Math.max(1,.55+i/700)):n)*(e.split?.86:1)&&e.z<this.maxZ,g=t?1:.06;if(a&&(e.split=h),(!h||e.z<3||e.z%2==0)&&d(e)&&u(e,m*(e.mesh?1:4)*g),a&&!h&&d(e)&&(t?this.left++:this.leftRound++),h){e.kids??=[0,1,2,3].map(t=>this.node(e.z+1,e.x*2+(t&1),e.y*2+(t>>1)));let r=c.length,a=!0;for(let r of e.kids){r.seen=this.frame;let e=l(r);e===2||e&&o?!p(r,t&&e===2)&&(e===2||!t)&&(a=!1):d(r)&&(r.z%2==0||r.size/i<n*2)&&u(r,Math.min(m,8)*.012)}if(a)return!0;c.length=r}if(!a&&!h&&this.picture(e,m*3,!1),e.mesh)return c.push([e,m,t]),!0;if(!h&&e.kids?.every(e=>e.mesh)){for(let n of e.kids){let e=l(n);(e===2||e&&o)&&(n.seen=this.frame,c.push([n,m,t&&e===2]))}return!0}return!1};for(let e of this.roots)p(e,!0);if(a&&(this.leftPics=0),a)for(let[t,n,r]of c){let i=t.mesh,a=i.userData.c;if(t.seen=t.cut=this.frame,!r){this.picture(t,n*.05,!0,!1);continue}i.visible=!0,i.matrix.makeTranslation(a[0]-e[0],a[1]-e[1],a[2]-e[2]),i.matrixWorldNeedsUpdate=!0,this.picture(t,n,!0),i.userData.shown=this.frame}}tidy(){let e=this.phone?480:850,t=[...this.nodes.values()].filter(e=>e.mesh&&e.z>2);if(t.length>e){t.sort((e,t)=>e.seen-t.seen);for(let n of t.slice(0,t.length-e)){if(this.frame-n.seen<60)break;this.drop(n),n.asked=!1}}let n=[...this.pics].filter(([,e])=>e.tex),r=this.phone?160:320;if(n.length>r){n.sort((e,t)=>e[1].seen-t[1].seen);for(let[e,t]of n.slice(0,n.length-r))this.frame-t.seen>60&&(t.tex.dispose(),this.pics.delete(e))}}dispose(){this.stop.abort(),this.dead=!0;for(let e of this.workers)e.terminate();for(let e of this.nodes.values())this.drop(e);for(let e of this.pics.values())e.tex?.dispose();this.map.dispose(),this.night?.dispose(),this.white.dispose()}};function Ke(e,t=!1){let n=e[0].index!==null,r=new Set(Object.keys(e[0].attributes)),i=new Set(Object.keys(e[0].morphAttributes)),a={},o={},s=e[0].morphTargetsRelative,c=new T,l=0;for(let u=0;u<e.length;++u){let d=e[u],f=0;if(n!==(d.index!==null))return console.error(`THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index `+u+`. All geometries must have compatible attributes; make sure index attribute exists among all geometries, or in none of them.`),null;for(let e in d.attributes){if(!r.has(e))return console.error(`THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index `+u+`. All geometries must have compatible attributes; make sure "`+e+`" attribute exists among all geometries, or in none of them.`),null;a[e]===void 0&&(a[e]=[]),a[e].push(d.attributes[e]),f++}if(f!==r.size)return console.error(`THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index `+u+`. Make sure all geometries have the same number of attributes.`),null;if(s!==d.morphTargetsRelative)return console.error(`THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index `+u+`. .morphTargetsRelative must be consistent throughout all geometries.`),null;for(let e in d.morphAttributes){if(!i.has(e))return console.error(`THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index `+u+`.  .morphAttributes must be consistent throughout all geometries.`),null;o[e]===void 0&&(o[e]=[]),o[e].push(d.morphAttributes[e])}if(t){let e;if(n)e=d.index.count;else if(d.attributes.position!==void 0)e=d.attributes.position.count;else return console.error(`THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index `+u+`. The geometry must have either an index or a position attribute`),null;c.addGroup(l,e,u),l+=e}}if(n){let t=0,n=[];for(let r=0;r<e.length;++r){let i=e[r].index;for(let e=0;e<i.count;++e)n.push(i.getX(e)+t);t+=e[r].attributes.position.count}c.setIndex(n)}for(let e in a){let t=qe(a[e]);if(!t)return console.error(`THREE.BufferGeometryUtils: .mergeGeometries() failed while trying to merge the `+e+` attribute.`),null;c.setAttribute(e,t)}for(let e in o){let t=o[e][0].length;if(t!==0){c.morphAttributes=c.morphAttributes||{},c.morphAttributes[e]=[];for(let n=0;n<t;++n){let t=[];for(let r=0;r<o[e].length;++r)t.push(o[e][r][n]);let r=qe(t);if(!r)return console.error(`THREE.BufferGeometryUtils: .mergeGeometries() failed while trying to merge the `+e+` morphAttribute.`),null;c.morphAttributes[e].push(r)}}}return c}function qe(e){let t,n,r,i=-1,a=0;for(let o=0;o<e.length;++o){let s=e[o];if(t===void 0&&(t=s.array.constructor),t!==s.array.constructor)return console.error(`THREE.BufferGeometryUtils: .mergeAttributes() failed. BufferAttribute.array must be of consistent array types across matching attributes.`),null;if(n===void 0&&(n=s.itemSize),n!==s.itemSize)return console.error(`THREE.BufferGeometryUtils: .mergeAttributes() failed. BufferAttribute.itemSize must be consistent across matching attributes.`),null;if(r===void 0&&(r=s.normalized),r!==s.normalized)return console.error(`THREE.BufferGeometryUtils: .mergeAttributes() failed. BufferAttribute.normalized must be consistent across matching attributes.`),null;if(i===-1&&(i=s.gpuType),i!==s.gpuType)return console.error(`THREE.BufferGeometryUtils: .mergeAttributes() failed. BufferAttribute.gpuType must be consistent across matching attributes.`),null;a+=s.count*n}let o=new t(a),s=new w(o,n,r),c=0;for(let t=0;t<e.length;++t){let r=e[t];if(r.isInterleavedBufferAttribute){let e=c/n;for(let t=0,i=r.count;t<i;t++)for(let i=0;i<n;i++){let n=r.getComponent(t,i);s.setComponent(t+e,i,n)}}else o.set(r.array,c);c+=r.count*n}return i!==void 0&&(s.gpuType=i),s}function Je(e,t=1e-4){t=Math.max(t,2**-52);let n={},r=e.getIndex(),i=e.getAttribute(`position`),a=r?r.count:i.count,o=0,s=Object.keys(e.attributes),c={},l={},u=[],d=[`getX`,`getY`,`getZ`,`getW`],f=[`setX`,`setY`,`setZ`,`setW`];for(let t=0,n=s.length;t<n;t++){let n=s[t],r=e.attributes[n];c[n]=new r.constructor(new r.array.constructor(r.count*r.itemSize),r.itemSize,r.normalized);let i=e.morphAttributes[n];i&&(l[n]||(l[n]=[]),i.forEach((e,t)=>{let r=new e.array.constructor(e.count*e.itemSize);l[n][t]=new e.constructor(r,e.itemSize,e.normalized)}))}let p=t*.5,m=10**Math.log10(1/t),h=p*m;for(let t=0;t<a;t++){let i=r?r.getX(t):t,a=``;for(let t=0,n=s.length;t<n;t++){let n=s[t],r=e.getAttribute(n),o=r.itemSize;for(let e=0;e<o;e++)a+=`${~~(r[d[e]](i)*m+h)},`}if(a in n)u.push(n[a]);else{for(let t=0,n=s.length;t<n;t++){let n=s[t],r=e.getAttribute(n),a=e.morphAttributes[n],u=r.itemSize,p=c[n],m=l[n];for(let e=0;e<u;e++){let t=d[e],n=f[e];if(p[n](o,r[t](i)),a)for(let e=0,r=a.length;e<r;e++)m[e][n](o,a[e][t](i))}}n[a]=o,u.push(o),o++}}let g=e.clone();for(let t in e.attributes){let e=c[t];if(g.setAttribute(t,new e.constructor(e.array.slice(0,o*e.itemSize),e.itemSize,e.normalized)),t in l)for(let e=0;e<l[t].length;e++){let n=l[t][e];g.morphAttributes[t][e]=new n.constructor(n.array.slice(0,o*n.itemSize),n.itemSize,n.normalized)}}return g.setIndex(u),g}function Ye(e,t){if(t===0)return console.warn(`THREE.BufferGeometryUtils.toTrianglesDrawMode(): Geometry already defined as triangles.`),e;if(t===2||t===1){let n=e.getIndex();if(n===null){let t=[],r=e.getAttribute(`position`);if(r!==void 0){for(let e=0;e<r.count;e++)t.push(e);e.setIndex(t),n=e.getIndex()}else return console.error(`THREE.BufferGeometryUtils.toTrianglesDrawMode(): Undefined position attribute. Processing not possible.`),e}let r=n.count-2,i=[];if(t===2)for(let e=1;e<=r;e++)i.push(n.getX(0)),i.push(n.getX(e)),i.push(n.getX(e+1));else for(let e=0;e<r;e++)e%2==0?(i.push(n.getX(e)),i.push(n.getX(e+1)),i.push(n.getX(e+2))):(i.push(n.getX(e+2)),i.push(n.getX(e+1)),i.push(n.getX(e)));i.length/3!==r&&console.error(`THREE.BufferGeometryUtils.toTrianglesDrawMode(): Unable to generate correct amount of triangles.`);let a=e.clone();return a.setIndex(i),a.clearGroups(),a}return console.error(`THREE.BufferGeometryUtils.toTrianglesDrawMode(): Unknown draw mode:`,t),e}var Q=Math.PI/180,Xe=null,Ze=e=>Xe??=Promise.all([fetch(e+`stars.bin`).then(e=>e.arrayBuffer()),fetch(e+`stars.json`).then(e=>e.json())]).then(([e,t])=>({n:e.byteLength/24,f:new Float32Array(e),names:t})),Qe=e=>{let t=4600*(1/(.92*e+1.7)+1/(.92*e+.62))/100;return[t<=66?1:Math.min(1,1.2929*(t-60)**-.1332),t<=66?Math.max(0,Math.min(1,.39*Math.log(t)-.6318)):Math.min(1,1.1299*(t-60)**-.0755),t>=66?1:t<=19?0:Math.max(0,Math.min(1,.5432*Math.log(t-10)-1.1963))]},$=(e,t)=>{let n=Math.cos(t*Q);return[n*Math.cos(e*Q),n*Math.sin(e*Q),Math.sin(t*Q)]},$e=class{w;auFromSun;back=new ae;veil;turn=new a;sun;glow;hang=null;star=null;milky;constructor(e,t,a,o){this.w=e,this.auFromSun=o,this.back.add(this.turn);let s=(e,t)=>new C(e,t);this.milky=s(new p(5,48,32),new ce({side:1,depthWrite:!1,depthTest:!1,color:0}));let c=$(192.8595,27.1284),l=$(266.405,-28.9362),u=new m(...c),d=new m(...l).normalize(),f=new m().crossVectors(d,u);this.milky.matrixAutoUpdate=!1,this.milky.matrix.makeBasis(d,u,f),this.turn.add(this.milky),new b().load(t+`sky.webp`,e=>{e.colorSpace=te,this.milky.material.map=e,this.milky.material.color.setScalar(2.2),this.milky.material.needsUpdate=!0}),Ze(t).then(e=>{let t=new Float32Array(e.n*3),n=new Float32Array(e.n*4);for(let r=0;r<e.n;r++){let i=r*6,a=$(e.f[i],e.f[i+1]),o=Qe(e.f[i+4]);t.set([a[0]*4,a[1]*4,a[2]*4],r*3),n.set([...o,e.f[i+3]],r*4)}let i=new T;i.setAttribute(`position`,new w(t,3)),i.setAttribute(`c`,new w(n,4)),this.star=new r({transparent:!0,depthTest:!1,depthWrite:!1,blending:2,uniforms:{uPx:{value:devicePixelRatio},uDim:{value:1}},vertexShader:`attribute vec4 c; uniform float uPx; varying vec4 v; void main(){ float b = pow(10., -.4 * (c.w - 2.)); v = vec4(c.rgb, clamp(b * 1.1, .10, 1.)); gl_PointSize = uPx * clamp(1.5 + 1.9 * pow(b, .42), 1.6, 9.); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,fragmentShader:`varying vec4 v; uniform float uDim; void main(){ float d = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(mix(v.rgb, vec3(1.), .35) * v.a * (exp(-d * d * 5.) * 1.25 * uDim), 1.); }`});let a=new le(i,this.star);a.frustumCulled=!1,a.renderOrder=1,this.turn.add(a)});let h=e=>{let t=document.createElement(`canvas`);t.width=t.height=128;let n=t.getContext(`2d`),r=n.createRadialGradient(64,64,0,64,64,64);return e.forEach(([e,t])=>r.addColorStop(e,t)),n.fillStyle=r,n.fillRect(0,0,128,128),new re(t)},g=(e,t)=>{let n=new de(new i({map:e,transparent:!0,depthTest:!1,depthWrite:!1,blending:2,opacity:t}));return n.renderOrder=3,this.back.add(n),n};if(this.glow=g(h([[0,`rgba(255,240,214,.95)`],[.08,`rgba(255,226,180,.42)`],[.3,`rgba(255,206,150,.10)`],[1,`rgba(255,190,130,0)`]]),1),this.sun=g(h([[0,`#fff`],[.62,`#fffdf4`],[.74,`rgba(255,240,205,.5)`],[1,`rgba(255,220,160,0)`]]),1),e.hang){let i=n(e.hang[0]),a=Math.max(i.R/e.hang[1],.004)*3,o=new r({uniforms:{m:{value:null},s:{value:new m(0,0,1)},on:{value:0}},vertexShader:`varying vec2 u; varying vec3 n; void main(){ u = uv; n = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,fragmentShader:`uniform sampler2D m; uniform vec3 s; uniform float on; varying vec2 u; varying vec3 n; void main(){ vec3 c = pow(texture2D(m, u).rgb, vec3(2.2)) * (smoothstep(-.05, .8, dot(normalize(n), s)) * 1.7 + .012); gl_FragColor = vec4(pow(c * on, vec3(1. / 2.2)), 1.); }`});this.hang=new C(new p(a,48,32),o),this.hang.position.set(0,0,3).applyAxisAngle(new m(0,1,0),0),this.hang.rotation.y=Math.PI,this.hang.renderOrder=2,this.back.add(this.hang),new b().load(`${t}${i.id}-s.webp`,e=>{o.uniforms.m.value=e,o.uniforms.on.value=1}),i.ring&&new b().load(t+i.ring.file,e=>{let t=et(i.ring.r0/i.R*a,i.ring.r1/i.R*a),n=new C(t,new ce({map:e,transparent:!0,side:2,opacity:.9}));n.rotation.x=Math.PI/2+.006,n.renderOrder=3,this.hang.add(n)})}this.veil=new C(new T().setAttribute(`position`,new w(new Float32Array([-1,-1,0,3,-1,0,-1,3,0]),3)),new r({uniforms:{...a,uInv:{value:new E}},transparent:!0,depthWrite:!1,blending:5,blendSrc:201,blendDst:205,vertexShader:`varying vec2 v; void main(){ v = position.xy; gl_Position = vec4(position.xy, 0.9999999, 1.0); }`,fragmentShader:`precision highp float; varying vec2 v; uniform mat4 uInv; ${Ie} void main(){ vec4 h = uInv * vec4(v, 0.5, 1.0); vec4 a = air(normalize(h.xyz / h.w), 1e9, 10); vec3 c = a.rgb * .92; c = (c * (2.51 * c + .03)) / (c * (2.43 * c + .59) + .14); c = pow(clamp(c, 0., 1.), vec3(1. / 2.2)); gl_FragColor = vec4(c, clamp(a.a * 1.2 + max(c.r, max(c.g, c.b)) * .9, 0., 1.)); }`})),this.veil.frustumCulled=!1,this.veil.renderOrder=50,this.veil.visible=!!e.air}update(e,n,r,i,a){let o=t(this.w,r);this.turn.matrixAutoUpdate=!1,this.turn.matrix.set(...o[0],0,...o[1],0,...o[2],0,0,0,0,1),this.turn.matrixWorldNeedsUpdate=!0,this.milky.material.color.setScalar(2.2*(1-a*.85)*i),this.star&&(this.star.uniforms.uDim.value=Math.max(0,1-a*1.15)*i);let s=Math.max(.5/Math.max(this.auFromSun,.3),.045)*.06;this.sun.position.copy(n).multiplyScalar(3.5),this.glow.position.copy(this.sun.position),this.sun.scale.setScalar(s*7),this.glow.scale.setScalar(Math.min(3.6,1.1+1.5/this.auFromSun));let c=this.w.kind!==`star`;this.sun.visible=this.glow.visible=c,this.hang&&this.hang.material.uniforms.s.value.copy(n),this.veil.material.uniforms.uInv.value.multiplyMatrices(new E().extractRotation(e.matrixWorld),e.projectionMatrixInverse)}static toBody(n,r,i,a){return e(t(n,r),$(i,a))}};function et(e,t){let n=new o(e,t,180,1),r=n.attributes.position,i=n.attributes.uv;for(let n=0;n<r.count;n++)i.setXY(n,(Math.hypot(r.getX(n),r.getY(n))-e)/(t-e),.5);return n}export{Qe as a,Ye as c,Ue as d,we as f,et as i,Ge as l,k as m,$ as n,Ke as o,Ce as p,Ze as r,Je as s,$e as t,X as u};