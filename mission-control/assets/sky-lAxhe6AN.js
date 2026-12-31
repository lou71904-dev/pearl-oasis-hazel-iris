import{i as e,r as t,s as n,u as r}from"./index-CT5A2pbs.js";import{$ as i,Dt as a,E as o,Et as s,F as c,Ft as l,G as u,Gt as d,Ht as f,Jt as p,K as m,Kt as h,M as g,Ot as _,Pt as v,Rt as ee,ShaderLib as y,Tt as b,UniformsLib as x,V as te,Vt as ne,Xt as re,_t as ie,b as S,c as ae,et as oe,i as se,j as ce,kt as C,nt as le,o as w,qt as T,s as E,tt as D,v as O,w as ue,zt as de}from"./three.module-GgjrcLAz.js";import{i as fe,t as pe}from"./files-blc8GfCb.js";var me=new se,k=new T,he=class extends ce{constructor(){super(),this.isLineSegmentsGeometry=!0,this.type=`LineSegmentsGeometry`,this.setIndex([0,2,1,2,3,1,2,4,3,4,5,3,4,6,5,6,7,5]),this.setAttribute(`position`,new ue([-1,2,0,1,2,0,-1,1,0,1,1,0,-1,0,0,1,0,0,-1,-1,0,1,-1,0],3)),this.setAttribute(`uv`,new ue([-1,2,1,2,-1,1,1,1,-1,-1,1,-1,-1,-2,1,-2],2))}applyMatrix4(e){let t=this.attributes.instanceStart,n=this.attributes.instanceEnd;return t!==void 0&&(t.applyMatrix4(e),n.applyMatrix4(e),t.needsUpdate=!0),this.boundingBox!==null&&this.computeBoundingBox(),this.boundingSphere!==null&&this.computeBoundingSphere(),this}setPositions(e){let t;e instanceof Float32Array?t=e:Array.isArray(e)&&(t=new Float32Array(e));let n=new g(t,6,1);return this.setAttribute(`instanceStart`,new c(n,3,0)),this.setAttribute(`instanceEnd`,new c(n,3,3)),this.instanceCount=this.attributes.instanceStart.count,this.computeBoundingBox(),this.computeBoundingSphere(),this}setColors(e){let t;e instanceof Float32Array?t=e:Array.isArray(e)&&(t=new Float32Array(e));let n=new g(t,6,1);return this.setAttribute(`instanceColorStart`,new c(n,3,0)),this.setAttribute(`instanceColorEnd`,new c(n,3,3)),this}fromWireframeGeometry(e){return this.setPositions(e.attributes.position.array),this}fromEdgesGeometry(e){return this.setPositions(e.attributes.position.array),this}fromMesh(e){return this.fromWireframeGeometry(new re(e.geometry)),this}fromLineSegments(e){let t=e.geometry;return this.setPositions(t.attributes.position.array),this}computeBoundingBox(){this.boundingBox===null&&(this.boundingBox=new se);let e=this.attributes.instanceStart,t=this.attributes.instanceEnd;e!==void 0&&t!==void 0&&(this.boundingBox.setFromBufferAttribute(e),me.setFromBufferAttribute(t),this.boundingBox.union(me))}computeBoundingSphere(){this.boundingSphere===null&&(this.boundingSphere=new v),this.boundingBox===null&&this.computeBoundingBox();let e=this.attributes.instanceStart,t=this.attributes.instanceEnd;if(e!==void 0&&t!==void 0){let n=this.boundingSphere.center;this.boundingBox.getCenter(n);let r=0;for(let i=0,a=e.count;i<a;i++)k.fromBufferAttribute(e,i),r=Math.max(r,n.distanceToSquared(k)),k.fromBufferAttribute(t,i),r=Math.max(r,n.distanceToSquared(k));this.boundingSphere.radius=Math.sqrt(r),isNaN(this.boundingSphere.radius)&&console.error(`THREE.LineSegmentsGeometry.computeBoundingSphere(): Computed radius is NaN. The instanced position data is likely to have NaN values.`,this)}}toJSON(){}};x.line={worldUnits:{value:1},linewidth:{value:1},resolution:{value:new h},dashOffset:{value:0},dashScale:{value:1},dashSize:{value:1},gapSize:{value:1}},y.line={uniforms:d.merge([x.common,x.fog,x.line]),vertexShader:`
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
		`};var A=class extends C{constructor(e){super({type:`LineMaterial`,uniforms:d.clone(y.line.uniforms),vertexShader:y.line.vertexShader,fragmentShader:y.line.fragmentShader,clipping:!0}),this.isLineMaterial=!0,this.setValues(e)}get color(){return this.uniforms.diffuse.value}set color(e){this.uniforms.diffuse.value=e}get worldUnits(){return`WORLD_UNITS`in this.defines}set worldUnits(e){e===!0!==this.worldUnits&&(this.needsUpdate=!0),e===!0?this.defines.WORLD_UNITS=``:delete this.defines.WORLD_UNITS}get linewidth(){return this.uniforms.linewidth.value}set linewidth(e){this.uniforms.linewidth&&(this.uniforms.linewidth.value=e)}get dashed(){return`USE_DASH`in this.defines}set dashed(e){e===!0!==this.dashed&&(this.needsUpdate=!0),e===!0?this.defines.USE_DASH=``:delete this.defines.USE_DASH}get dashScale(){return this.uniforms.dashScale.value}set dashScale(e){this.uniforms.dashScale.value=e}get dashSize(){return this.uniforms.dashSize.value}set dashSize(e){this.uniforms.dashSize.value=e}get dashOffset(){return this.uniforms.dashOffset.value}set dashOffset(e){this.uniforms.dashOffset.value=e}get gapSize(){return this.uniforms.gapSize.value}set gapSize(e){this.uniforms.gapSize.value=e}get opacity(){return this.uniforms.opacity.value}set opacity(e){this.uniforms&&(this.uniforms.opacity.value=e)}get resolution(){return this.uniforms.resolution.value}set resolution(e){this.uniforms.resolution.value.copy(e)}get alphaToCoverage(){return`USE_ALPHA_TO_COVERAGE`in this.defines}set alphaToCoverage(e){this.defines&&(e===!0!==this.alphaToCoverage&&(this.needsUpdate=!0),e===!0?this.defines.USE_ALPHA_TO_COVERAGE=``:delete this.defines.USE_ALPHA_TO_COVERAGE)}},j=new p,ge=new T,_e=new T,M=new p,N=new p,P=new p,ve=new T,ye=new oe,F=new te,be=new T,I=new se,L=new v,R=new p,z,B;function xe(e,t,n){return R.set(0,0,-t,1).applyMatrix4(e.projectionMatrix),R.multiplyScalar(1/R.w),R.x=B/n.width,R.y=B/n.height,R.applyMatrix4(e.projectionMatrixInverse),R.multiplyScalar(1/R.w),Math.abs(Math.max(R.x,R.y))}function Se(e,t){let n=e.matrixWorld,r=e.geometry,i=r.attributes.instanceStart,a=r.attributes.instanceEnd,o=Math.min(r.instanceCount,i.count);for(let r=0,s=o;r<s;r++){F.start.fromBufferAttribute(i,r),F.end.fromBufferAttribute(a,r),F.applyMatrix4(n);let o=new T,s=new T;z.distanceSqToSegment(F.start,F.end,s,o),s.distanceTo(o)<B*.5&&t.push({point:s,pointOnLine:o,distance:z.origin.distanceTo(s),object:e,face:null,faceIndex:r,uv:null,uv1:null})}}function Ce(e,t,n){let r=t.projectionMatrix,a=e.material.resolution,o=e.matrixWorld,s=e.geometry,c=s.attributes.instanceStart,l=s.attributes.instanceEnd,u=Math.min(s.instanceCount,c.count),d=-t.near;z.at(1,P),P.w=1,P.applyMatrix4(t.matrixWorldInverse),P.applyMatrix4(r),P.multiplyScalar(1/P.w),P.x*=a.x/2,P.y*=a.y/2,P.z=0,ve.copy(P),ye.multiplyMatrices(t.matrixWorldInverse,o);for(let t=0,s=u;t<s;t++){if(M.fromBufferAttribute(c,t),N.fromBufferAttribute(l,t),M.w=1,N.w=1,M.applyMatrix4(ye),N.applyMatrix4(ye),M.z>d&&N.z>d)continue;if(M.z>d){let e=M.z-N.z,t=(M.z-d)/e;M.lerp(N,t)}else if(N.z>d){let e=N.z-M.z,t=(N.z-d)/e;N.lerp(M,t)}M.applyMatrix4(r),N.applyMatrix4(r),M.multiplyScalar(1/M.w),N.multiplyScalar(1/N.w),M.x*=a.x/2,M.y*=a.y/2,N.x*=a.x/2,N.y*=a.y/2,F.start.copy(M),F.start.z=0,F.end.copy(N),F.end.z=0;let s=F.closestPointToPointParameter(ve,!0);F.at(s,be);let u=i.lerp(M.z,N.z,s),f=u>=-1&&u<=1,p=ve.distanceTo(be)<B*.5;if(f&&p){F.start.fromBufferAttribute(c,t),F.end.fromBufferAttribute(l,t),F.start.applyMatrix4(o),F.end.applyMatrix4(o);let r=new T,i=new T;z.distanceSqToSegment(F.start,F.end,i,r),n.push({point:i,pointOnLine:r,distance:z.origin.distanceTo(i),object:e,face:null,faceIndex:t,uv:null,uv1:null})}}}var we=class extends D{constructor(e=new he,t=new A({color:Math.random()*16777215})){super(e,t),this.isLineSegments2=!0,this.type=`LineSegments2`}computeLineDistances(){let e=this.geometry,t=e.attributes.instanceStart,n=e.attributes.instanceEnd,r=new Float32Array(2*t.count);for(let e=0,i=0,a=t.count;e<a;e++,i+=2)ge.fromBufferAttribute(t,e),_e.fromBufferAttribute(n,e),r[i]=i===0?0:r[i-1],r[i+1]=r[i]+ge.distanceTo(_e);let i=new g(r,2,1);return e.setAttribute(`instanceDistanceStart`,new c(i,1,0)),e.setAttribute(`instanceDistanceEnd`,new c(i,1,1)),this}raycast(e,t){let n=this.material.worldUnits,r=e.camera;if(r===null&&!n&&console.error(`LineSegments2: "Raycaster.camera" needs to be set in order to raycast against LineSegments2 while worldUnits is set to false.`),n===!1&&(this.material.resolution.x===0||this.material.resolution.y===0))return;let i=e.params.Line2===void 0?0:e.params.Line2.threshold||0;z=e.ray;let a=this.matrixWorld,o=this.geometry,s=this.material;B=s.linewidth+i,o.boundingSphere===null&&o.computeBoundingSphere(),L.copy(o.boundingSphere).applyMatrix4(a);let c;if(c=n?B*.5:xe(r,Math.max(r.near,L.distanceToPoint(z.origin)),s.resolution),L.radius+=c,z.intersectsSphere(L)===!1)return;o.boundingBox===null&&o.computeBoundingBox(),I.copy(o.boundingBox).applyMatrix4(a);let l;l=n?B*.5:xe(r,Math.max(r.near,I.distanceToPoint(z.origin)),s.resolution),I.expandByScalar(l),z.intersectsBox(I)!==!1&&(n?Se(this,t):Ce(this,r,t))}onBeforeRender(e){let t=this.material.uniforms;t&&t.resolution&&(e.getViewport(j),this.material.uniforms.resolution.value.set(j.z,j.w))}},Te=class extends he{constructor(){super(),this.isLineGeometry=!0,this.type=`LineGeometry`}setPositions(e){let t=e.length-3,n=new Float32Array(2*t);for(let r=0;r<t;r+=3)n[2*r]=e[r],n[2*r+1]=e[r+1],n[2*r+2]=e[r+2],n[2*r+3]=e[r+3],n[2*r+4]=e[r+4],n[2*r+5]=e[r+5];return super.setPositions(n),this}setColors(e){let t=e.length-3,n=new Float32Array(2*t);for(let r=0;r<t;r+=3)n[2*r]=e[r],n[2*r+1]=e[r+1],n[2*r+2]=e[r+2],n[2*r+3]=e[r+3],n[2*r+4]=e[r+4],n[2*r+5]=e[r+5];return super.setColors(n),this}setFromPoints(e){let t=e.length-1,n=new Float32Array(6*t);for(let r=0;r<t;r++)n[6*r]=e[r].x,n[6*r+1]=e[r].y,n[6*r+2]=e[r].z||0,n[6*r+3]=e[r+1].x,n[6*r+4]=e[r+1].y,n[6*r+5]=e[r+1].z||0;return super.setPositions(n),this}fromLine(e){let t=e.geometry;return this.setPositions(t.attributes.position.array),this}},Ee=class extends we{constructor(e=new Te,t=new A({color:Math.random()*16777215})){super(e,t),this.isLine2=!0,this.type=`Line2`}},V=e=>({land:`lunar`,soil:`regolith`,paint:.45,crag:e.near.map(e=>e*.8),glow:[.055,.06,.085],...e,rocks:e.rocks??{col:e.near.map(e=>e*.95),n:1,shape:`boulder`}}),H=e=>V({soil:`ice`,land:`cracked`,glow:[.09,.16,.28],rocks:{col:[205,222,238],n:.8,shape:`shard`},...e}),De={mercury:V({paint:.65,near:[126,112,98],crag:[104,95,88],glow:[.34,.24,.1]}),venus:V({land:`lava`,soil:`lava`,near:[132,72,36],paint:.85,crag:[78,46,28],strata:.3,glow:void 0,clouds:{cover:.95,col:[1,.62,.28],alt:9,size:1,wisp:.25},rocks:{col:[110,72,44],n:1.2,shape:`slab`}}),earth:V({land:`earth`,soil:`earth`,near:[104,108,62],paint:0,vivid:.4,crag:[126,112,96],strata:.35,glow:void 0,sea:[0,-20],seaCol:[6,44,78],clouds:{cover:.46,col:[1,1,1],alt:2.2,size:1,wisp:.15},rocks:{col:[128,118,104],n:.6,shape:`boulder`}}),moon:V({near:[136,133,128],crag:[112,109,105],paint:.7}),mars:V({land:`desert`,soil:`sand`,near:[186,104,62],paint:.55,vivid:.22,crag:[122,64,42],strata:1,ripple:1,glow:void 0,clouds:{cover:.3,col:[1,.93,.88],alt:14,size:2.2,wisp:.9},rocks:{col:[128,72,50],n:1.2,shape:`boulder`}}),phobos:V({near:[112,98,86],crag:[80,70,62]}),deimos:V({near:[150,132,110],crag:[116,102,86]}),ceres:V({paint:.7,near:[94,92,88],crag:[74,73,72]}),vesta:V({near:[140,134,124],crag:[104,98,92]}),io:V({land:`lava`,soil:`lava`,near:[188,134,34],paint:.75,vivid:.7,crag:[104,74,44],glow:[.32,.26,.05],aurora:[.35,.75,.25],rocks:{col:[120,92,52],n:.7,shape:`slab`}}),europa:H({near:[214,206,194],crag:[148,112,86],paint:.35}),ganymede:H({near:[158,148,134],crag:[112,100,90],paint:.35,aurora:[.25,.85,.65]}),callisto:V({near:[116,104,90],crag:[150,144,134],glow:[.09,.11,.17]}),titan:V({land:`dunes`,soil:`sand`,near:[120,82,44],paint:.75,crag:[84,62,42],strata:.4,ripple:.8,glow:void 0,sea:[-250,56],seaCol:[18,12,6],clouds:{cover:.72,col:[1,.58,.24],alt:14,size:1.4,wisp:.1},rocks:{col:[150,122,88],n:.9,shape:`cobble`}}),enceladus:H({near:[232,240,248],crag:[150,188,214],paint:.4}),mimas:V({near:[176,174,170],crag:[142,141,140]}),tethys:V({soil:`ice`,near:[214,214,210],crag:[172,178,186]}),dione:V({soil:`ice`,near:[196,197,198],crag:[168,178,190]}),rhea:V({soil:`ice`,near:[182,182,180],crag:[150,153,158]}),iapetus:V({near:[150,130,112],paint:.15,crag:[96,80,68]}),miranda:H({land:`icehills`,near:[170,172,176],crag:[124,128,136]}),ariel:H({near:[178,176,174],crag:[132,132,134]}),umbriel:V({near:[96,96,99],crag:[70,70,74]}),titania:V({near:[158,146,138],crag:[118,108,104]}),oberon:V({near:[138,118,110],crag:[98,82,78]}),triton:H({land:`icehills`,near:[204,186,178],crag:[150,138,142],glow:[.1,.17,.3]}),pluto:H({land:`icehills`,near:[206,176,148],paint:.3,crag:[132,92,72],glow:void 0}),charon:V({near:[150,144,138],crag:[116,106,102]}),eris:V({soil:`ice`,near:[214,214,214],crag:[168,170,176]}),haumea:V({soil:`ice`,near:[216,208,204],crag:[172,156,152]})},Oe=V({near:[140,136,130]}),ke=(e,t)=>t?{...Oe,soil:`cloud`,paint:0,glow:void 0}:De[e]??Oe,U=Math.PI/180;function Ae(e,t){t.wrap?e.grids[0]?.wrap?e.grids[0]=t:e.grids.unshift(t):e.grids.push(t)}function je(e,t,n){let r=new Uint16Array(t*n);for(let i=0,a=0;i<n;i++)for(let n=0;n<t;n++,a++){let o=e[a*4]<<8|e[a*4+1],s=o&1?-(o+1>>1):o>>1,c=n?r[a-1]:0,l=i?r[a-t]:0,u=n&&i?r[a-t-1]:0;r[a]=c+l-u+s}return r}var Me=(e,t,n,r,i)=>t+.5*i*(n-e+i*(2*e-5*t+4*n-r+i*(3*(t-n)+r-e)));function Ne(e,t,n){let r=(t-e.lon)/e.d-.5,i=(e.lat-n)/e.d-.5,{w:a,h:o,data:s}=e;e.wrap&&(r=(r%a+a)%a);let c=Math.floor(r),l=Math.floor(i),u=r-c,d=i-l,f=t=>e.wrap?(t+a)%a:t<0?0:t>=a?a-1:t,p=e=>e<0?0:e>=o?o-1:e,m=f(c-1),h=f(c),g=f(c+1),_=f(c+2),v=e=>{let t=p(e)*a;return Me(s[t+m],s[t+h],s[t+g],s[t+_],u)};return e.min+e.q*Me(v(l-1),v(l),v(l+1),v(l+2),d)}var W={h:0,res:0};function Pe(e,t,n){let r=e.grids[0];if(!r)return W.h=0,W.res=e.R*.12,W;W.h=Ne(r,t,n),W.res=r.d*U*e.R;for(let r=1;r<e.grids.length;r++){let i=e.grids[r],a=(t-i.lon)/(i.w*i.d),o=(i.lat-n)/(i.h*i.d);if(a<=0||a>=1||o<=0||o>=1)continue;let s=Math.min(1,Math.min(a,1-a,o,1-o)/.06),c=s*s*(3-2*s);W.h+=(Ne(i,t,n)-W.h)*c,W.res+=(i.d*U*e.R-W.res)*c}return W}var G=(e,t,n,r)=>{let i=Math.imul(e,374761393)^Math.imul(t,668265263)^Math.imul(n,607000170)^Math.imul(r,1274126177);return i=Math.imul(i^i>>>13,1274126177),i^=i>>>16,(i>>>0)/4294967296},Fe=(e,t)=>Array.from({length:e},()=>({x:NaN,y:0,z:0,s:0,v:new Float64Array(t)})),Ie=Fe(64,8),Le=Fe(64,41);function K(e,t,n,r){let i=Math.floor(e),a=Math.floor(t),o=Math.floor(n),s=Ie[r&63],c=s.v;if(s.x!==i||s.y!==a||s.z!==o||s.s!==r){s.x=i,s.y=a,s.z=o,s.s=r;for(let e=0;e<8;e++)c[e]=G(i+(e&1),a+(e>>1&1),o+(e>>2),r)}let l=e-i,u=t-a,d=n-o;l=l*l*(3-2*l),u=u*u*(3-2*u),d=d*d*(3-2*d);let f=c[0]+(c[1]-c[0])*l,p=c[2]+(c[3]-c[2])*l,m=c[4]+(c[5]-c[4])*l,h=c[6]+(c[7]-c[6])*l,g=f+(p-f)*u;return(g+(m+(h-m)*u-g)*d)*2-1}function Re(e,t,n,r,i,a){let o=e/r,s=t/r,c=n/r,l=Math.floor(o-.5),u=Math.floor(s-.5),d=Math.floor(c-.5),f=Le[i/31&63],p=f.v;if(f.x!==l||f.y!==u||f.z!==d||f.s!==i){f.x=l,f.y=u,f.z=d,f.s=i;let e=0;for(let t=0;t<2;t++)for(let n=0;n<2;n++)for(let r=0;r<2;r++){let o=l+t,s=u+n,c=d+r,f=G(o,s,c,i);if(f>a)continue;let m=f/a,h=1+e++*5;p[h]=o+.5+(G(o,s,c,i+1)-.5)*.3,p[h+1]=s+.5+(G(o,s,c,i+2)-.5)*.3,p[h+2]=c+.5+(G(o,s,c,i+3)-.5)*.3,p[h+3]=.16+.2*m*m,p[h+4]=.35+.65*G(o,s,c,i+4)}p[0]=e}let m=0;for(let e=0,t=1;e<p[0];e++,t+=5){let e=o-p[t],n=s-p[t+1],i=c-p[t+2],a=p[t+3],l=e*e+n*n+i*i;if(l>3.61*a*a)continue;let u=Math.sqrt(l)/a;m+=(u<1?(u*u-1)*.34+.07*u*u:.07*Math.max(0,1-(u-1)/.9)**2)*a*r*p[t+4]}return m}var ze={v:0},q={x:0,y:0,z:0};function Be(e,t,n,r){let i=n*U,a=t*U,o=Math.cos(i);return Ve(e,o*Math.sin(a),Math.sin(i),o*Math.cos(a),t,n,r)}function Ve(e,t,n,r,i,a,o){let s=e.R,c=s*t,l=s*n,u=s*r;if(e.land===`earth`){let e=K(c/21e3,l/21e3,u/21e3,901)*.075+K(c/7e3,l/7e3,u/7e3,902)*.034+(o<1200?K(c/2300,l/2300,u/2300,903)*.012:0),t=K(c/21e3,l/21e3,u/21e3,911)*.075+K(c/7e3,l/7e3,u/7e3,912)*.034+(o<1200?K(c/2300,l/2300,u/2300,913)*.012:0);i+=e/Math.max(.1,Math.cos(a*U)),a+=t}let d=Pe(e,i,a),f=d.res,p=d.h;if(ze.v=0,e.clouds){let t=s*.0042,n=s*.16,r=e.seed,i=0,a=0,d=K(c/(s*.09),l/(s*.03),u/(s*.09),r+90)*s*.02;for(;n>o*2&&n>60;){let e=n>s*.006?2.6:1.3,f=K((c+d)/n,(l*e+d)/n,(u-d)/n,r++),m=Math.min(1,n/(2*o)-1);p+=((1-Math.abs(f))**2-.45)*t*m,n>o*6&&(i+=f*.5,a+=.5),t*=.56,n*=.47}return a&&i/a,p}let m=.55+.45*K(c/(s*.05),l/(s*.05),u/(s*.05),e.seed+7),h=0,g=0,_=s*.21,v=e.seed;for(;_>o*2&&_>.35;_*=.46,v++){let t=(f*2.1-_)/(f*1.1);if(t<=0)continue;t>1&&(t=1);let n=t*Math.min(1,_/(2*o)-1),r=K(c/_,l/_,u/_,v);p+=(v&1?r:(1-Math.abs(r))*1.3-.65)*n*_*e.rough*(.03+.1/(1+_/420))*(_<24?.34+.66*_/24:1)*m,_<4e3&&(h+=r*n,g+=1.4*n),e.craters&&_<f&&_>3&&(p+=n*Re(c,l,u,_*1.9,v*31,.42*e.craters))}if(q.x=c,q.y=l,q.z=u,p+=He(e,o,f)+Ue(e,c,l,u,o),g&&h/g,e.sea&&Math.abs(a)>e.sea[1]){let t=Math.min(1,(Math.abs(a)-e.sea[1])/4),n=e.sea[0]-(1-t)*(e.sea[1]>0?4e3:0);e.sea[1]>0&&(p-=3600*t),p<n?(ze.v=1,p=n):p<n+60&&(p=n+(p-n)**2/60*.6+(p-n)*.4)}return p}var J=(e,t,n)=>{let r=n<=e?0:n>=t?1:(n-e)/(t-e);return r*r*(3-2*r)},Y=(e,t)=>K(q.x/e,q.y/e,q.z/e,t);function He(e,t,n){let r=e.seed+200,i=Math.min(1,Math.max(0,(n-700)/2500));if(t>1500||i<=0)return 0;let a=i*Math.min(1,Math.max(0,(1500-t)/900)),o=e.land,s=0;if(o===`desert`||o===`earth`||o===`dunes`){let e=J(-.25,.45,Y(17e3,r+1));if(e>0){let n=(Y(3100,r+2)+.42*Y(1150,r+3)+.14*Y(390,r+4))*2.6+.35,i=o===`dunes`?45:o===`earth`?80:95,a=Math.floor(n),c=n-a,l=t<60?J(.7,.93,c+.03*Y(47,r+5)):J(.6,1,c);s+=e*i*(Math.max(0,a)+(a>=0?l:0)+Math.max(0,c)*.1)}}else if(o===`lava`){for(let e=0;e<3;e++){let n=[4200,1300,380][e];if(n<t*4)break;s+=J(-.05,.05+t/n,Y(n,r+10+e)+.25*Y(n*.23,r+14+e))*[46,17,6][e]}let e=Y(9e3,r+18);if(e>.42){let t=(e-.42)/.4;s+=900*t*t-(t>.72?(t-.72)*1500:0)}}else if(o===`cracked`){for(let e=0;e<4;e++){let n=[14e3,6100,2300,700][e],i=[.03,.034,.045,.06][e],a=[190,120,52,15][e];if(n*i<t)break;let o=e&1?.35:2.4,c=Math.abs(K((q.x+q.y*.6)/n,q.y*o/n,(q.z-q.x*.4)/n,r+20+e)+.12*Y(n*.2,r+25+e))/i;c<3&&(s+=a*(Math.exp(-((c-1)**2)*2.2)-.35*Math.exp(-c*c*6)))}s+=Math.floor((Y(900,r+30)+1)*3.5)*9*J(.05,.3,Y(9e3,r+31))}else if(o===`icehills`){let e=J(.02,.4,Y(26e3,r+40));if(e>0){let n=1-Math.abs(Y(5200,r+41)),i=1-Math.abs(Y(1900,r+42));s+=e*(900*n*n*n+340*n*i*i+(t<200?90*(1-Math.abs(Y(520,r+43)))**2:0)-320)}t<40&&(s+=5*(1-Math.abs(Y(130,r+44)))**3)}else{let e=1-Math.abs(Y(6800,r+50));s+=J(0,.5,Y(3e4,r+51))*520*e*e,t<260&&(s+=26*Y(900,r+52))}return s*a}function Ue(e,t,n,r,i){let a=Math.min(1,(13-i)/7);if(!e.dunes||a<=0)return 0;let o=e.seed+60,s=K(t/900,n/900,r/900,o)*3.2+K(t/210,n/210,r/210,o+2)*.35,c=Math.max(0,K(t/2600,n/2600,r/2600,o+1)+e.dunes-.45);if(c<=0)return 0;let l=(t*.6+r*.35+n*.72)/74+s,u=l-Math.floor(l);return a*Math.min(1,c*3)*6.5*(u<.72?J(0,1,u/.72):1-J(0,1,(u-.72)/.28))}var X=Math.PI/180,We=(e,t)=>{let n=Math.cos(t*X);return[n*Math.sin(e*X),Math.sin(t*X),n*Math.cos(e*X)]},Ge=`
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
  }`,Ke=`vec3 tone(vec3 c){ c *= 0.92; c = (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14); return pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2)); }`,qe=()=>({uSun:{value:new T(0,0,1)},uCamUp:{value:new T(0,1,0)},uBeta:{value:new T},uAirCol:{value:new T},uRk:{value:1},uAltk:{value:1},uHk:{value:0},uMie:{value:0}}),Je=.6,Ye=.87,Xe=.9,Ze=.97,Qe=16384,$e=`
  attribute vec4 pos4, to4; uniform float uEx, uExt, uFade, uTop, uTN; uniform vec3 uOrg; uniform vec2 uRel, uTile0; uniform vec4 uCo;
  varying vec3 vP, vUp; varying vec2 vS, vSC, vT; varying float vH, vK;
  void main(){
    vec2 rel = uRel + (uv - 0.5) * uExt; float c = max(abs(rel.x), abs(rel.y)) / (uExt * 0.5), e = max(abs(uv.x - 0.5), abs(uv.y - 0.5)) * 2.0;
    float k = max(max(smoothstep(${Je}, ${Ye}, c), smoothstep(${Xe}, ${Ze}, e)), 1.0 - uFade) * (1.0 - uTop);
    vec4 q = mix(pos4, to4, k); vUp = normalize(uOrg + q.xyz); vH = q.w; vK = k;
    vS = (uv * uTN + 0.5) / (uTN + 1.0); vSC = (uv * uCo.x + uCo.yz) * uTN / (uTN + 1.0) + 0.5 / (uTN + 1.0); vT = uTile0 + uv * uExt;
    vec4 w = modelMatrix * vec4(q.xyz + vUp * q.w * (uEx - 1.0), 1.0); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w;
  }`,et=`
  precision highp float;
  uniform sampler2D uMap, uSlope, uCoarse, uNight, uSoil, uCrag; uniform vec3 uAE, uAU, uNear, uRockC, uSeaC, uSkyC; uniform float uEx, uLook, uLo, uHi, uTime, uKind, uGrid, uGain, uPaint, uStrata, uRipple, uFlat, uRough, uVivid;
  varying vec3 vP, vUp; varying vec2 vS, vSC, vT; varying float vH, vK;
  ${Ge}
  ${Ke}
  vec3 ramp(float t){ t = clamp(t, 0.0, 1.0);
    vec3 a = vec3(.09,.12,.36), b = vec3(.10,.42,.62), c = vec3(.30,.62,.42), d = vec3(.88,.78,.38), e = vec3(.80,.38,.18), f = vec3(.97,.94,.92);
    return t < .2 ? mix(a,b,t*5.) : t < .4 ? mix(b,c,(t-.2)*5.) : t < .6 ? mix(c,d,(t-.4)*5.) : t < .8 ? mix(d,e,(t-.6)*5.) : mix(e,f,(t-.8)*5.); }
  // Two sizes of the same picture, chosen by how far away the ground is, so there is always something to see and never a blur.
  float s0, s1, sf;
  vec4 two(sampler2D t, vec2 p, vec2 a, vec2 b){ return mix(textureGrad(t, p / s0, a / s0, b / s0), textureGrad(t, p.yx / s1 + .37, a.yx / s1, b.yx / s1).grba, sf); }
  void main(){
    vec3 up = normalize(vUp), V = normalize(-vP), E = normalize(uAE - (dot(uAE, up) / (1.0 + dot(uAU, up))) * (uAU + up)), Nn = cross(up, E);
    vec4 s = mix(texture2D(uSlope, vS), texture2D(uCoarse, vSC), vK); vec3 n = vec3((s.rg - 0.5) * 2.0, 0.0); n.z = sqrt(max(0.02, 1.0 - dot(n.xy, n.xy))); n.xy *= uEx; n = normalize(n);
    float dist = length(vP), var = (s.b - 0.5) * 2.0, steep = 1.0 - n.z, day = smoothstep(-0.10, 0.12, dot(up, uSun));
    // The sheet is made of flat pieces that dip under the true curve. Take that out before working out the haze, or it shows as a grid.
    float haze = dist - (1.0 - length(vUp)) * uRk * 1000.0 / max(dot(up, V), 0.15);
    // Where this is on the world's map. Longitude wraps, so the sampler is told the true step.
    vec2 g = vec2(atan(up.x, up.z) * 0.15915494 + 0.5, asin(clamp(up.y, -1.0, 1.0)) * 0.31830989 + 0.5), g1 = dFdx(g), g2 = dFdy(g); g1.x -= floor(g1.x + .5); g2.x -= floor(g2.x + .5);
    vec3 map = pow(textureGrad(uMap, g, g1, g2).rgb, vec3(2.2)) * uGain; { float l0 = dot(map, vec3(.3, .55, .15)); map = max(mix(vec3(l0), map, 1.0 + uVivid), 0.0) * mix(1.0, clamp(l0 / .22, .35, 1.6), uVivid); } vec3 alb = map;
    float x = clamp(log2(max(dist * (uKind > .5 ? .03 : 1.0), 1.0) * .17) * .5, 0.0, 5.999), i0 = floor(x); sf = smoothstep(.15, .85, x - i0); s0 = 2.0 * exp2(2.0 * i0); s1 = s0 * 4.0;
    vec2 t1 = dFdx(vT), t2 = dFdy(vT);
    if (uKind > 1.5) {   // the Sun
      vec4 a = two(uSoil, vT / 64. + uTime * .002, t1 / 64., t2 / 64.), b = texture2D(uSoil, g * vec2(60., 30.) + uTime * .004), d = texture2D(uSoil, g * vec2(18., 9.) - uTime * .002);
      vec3 c = mix(vec3(1.0, .20, .015), vec3(1.0, .84, .40), clamp(dot(alb, vec3(.4)) * 1.1 + (b.b - .5) * .7 + (d.a - .5) * .5 + var * .25, 0., 1.));
      float mu = max(dot(up, V), 0.0); gl_FragColor = vec4(tone(c * c * (.18 + 1.2 * mu)), 1.0); return;
    }
    if (uKind > 0.5) {   // cloud tops
      float cl = clamp(1.0 - dist / (uRk * 900.0), 0.0, 1.0); vec4 a = two(uSoil, vT / 64., t1 / 64., t2 / 64.), b = texture2D(uSoil, g * vec2(26., 40.)), d2 = texture2D(uSoil, g.yx * vec2(90., 60.) + .3);
      n = normalize(vec3(n.xy * cl + ((b.rg - .5) * .5 + (d2.rg - .5) * .3 + (a.rg - .5) * 2.4) * .5 * cl, n.z)); vec3 N = normalize(E * n.x + Nn * n.y + up * n.z);
      alb *= 1.0 + ((b.b - .5) * .35 + (d2.b - .5) * .2) * cl + var * .16 * cl + (a.b - .5) * .85 * cl;
      // Tall tops in the light, and warm shadow far down between them.
      float top = smoothstep(-.8, 1.0, vH / (uRk * 4.2)); alb *= mix(vec3(1.0), mix(vec3(.50, .36, .30), vec3(1.22), top), cl); { float q = dot(alb, vec3(.3, .55, .15)); alb = mix(vec3(q), alb, 1.0 - .15 * cl); }
      float lit = smoothstep(-0.35, 1.0, dot(N, uSun)) * 1.05 * smoothstep(-0.03, 0.05, dot(up, uSun) + 0.02);
      vec3 c = alb * (exp(-uBeta * uHk * 0.7 / max(dot(up, uSun) + 0.12, 0.05)) * lit * 1.35 + uAirCol * (uBeta * uHk) * 0.3 * day + .012);
      if (uLook > 0.5) c = pow(ramp((vH - uLo) / (uHi - uLo)), vec3(2.2)) * lit * 1.6;
      vec4 a0 = air(-V, (haze + vH / max(dot(up, V), 0.2)) * 0.001, dist < 60000.0 ? 3 : 6); gl_FragColor = vec4(tone(c * (1.0 - a0.a) + a0.rgb), 1.0); return;
    }
    float close = 1.0 - smoothstep(4.0e4, 5.0e5, dist), detail = 1.0 - smoothstep(2.2e4, 1.1e5, dist), dry = smoothstep(.02, .20, s.a);
    // Colour: the map from far away, the real stuff underfoot as you come down to it.
    float lm = dot(map, vec3(.3, .55, .15)), ln = dot(uNear, vec3(.3, .55, .15)); vec3 near = uNear * mix(1.0, clamp(lm / max(ln, .01), .55, 1.7), .55);
    alb = mix(map, near, uPaint * close); alb *= 1.0 + var * mix(0.16, 0.30, close);
    vec4 so = detail > 0.0 ? two(uSoil, vT, t1, t2) : vec4(.5); vec2 lean = (so.rg - .5) * 2.0 * detail; float tn = (so.b - .5) * detail;
    // Bare rock wherever it is too steep for dust to lie.
    float rk = smoothstep(.055, .20, steep + (so.a - .5) * .07 * detail + var * .015) * (.45 + .55 * close) * uRough;
    vec3 soil = alb * (1.0 + tn * 1.35);
    if (rk > 0.003) {
      vec3 rc = mix(alb * .72, uRockC * clamp(lm / max(ln, .01), .6, 1.5), .35 + .4 * close); vec2 w = n.xy * n.xy + 1e-4; w /= w.x + w.y;
      vec2 c1 = vec2(vT.y, vH), d1 = vec2(t1.y, dFdx(vH)), e1 = vec2(t2.y, dFdy(vH)), c2 = vec2(vT.x, vH), d2 = vec2(t1.x, d1.y), e2 = vec2(t2.x, e1.y);
      vec4 cr = detail > 0.0 ? two(uCrag, c1, d1, e1) * w.x + two(uCrag, c2, d2, e2) * w.y : vec4(.5);
      // Layers laid down over ages, one on top of the other.
      float hh = vH + var * 6.0 + (cr.a - .5) * 3.0, band = texture2D(uCrag, vec2(.31, hh / 260.0)).b - .5 + (texture2D(uCrag, vec2(.67, hh / 47.0)).b - .5) * .8 * (1.0 - smoothstep(3000., 14000., dist)) + (texture2D(uCrag, vec2(.11, hh / 9.0)).b - .5) * .6 * (1.0 - smoothstep(250., 1500., dist));
      rc *= 1.0 + uStrata * band * 1.1; rc *= 1.0 + (cr.b - .5) * 1.3 * detail;
      soil = mix(soil, rc, rk); lean = mix(lean, (cr.rg - .5) * 2.4 * detail, rk);
    }
    alb = soil / (1.0 + .95 * soil);
    // Wind ripples in loose sand.
    if (uRipple > 0.0 && dist < 260.0) { vec4 wv = texture2D(uSoil, vT / 128.0); float ph = dot(vT, vec2(.83, .56)) / .72 + wv.a * 9.0 + var * 2.0, fw = fwidth(ph), m = uRipple * (1.0 - rk) * smoothstep(.42, .62, texture2D(uSoil, vT.yx / 512.0).a) * (1.0 - smoothstep(.12, .45, fw)); float q = ph * 6.2831853; lean += vec2(.83, .56) * (cos(q) + .4 * cos(2.0 * q + .8)) * .20 * m; alb *= 1.0 + sin(q) * .07 * m; }
    // Dust pools in the hollows.
    alb *= mix(1.0, 1.10, smoothstep(0.80, 0.95, s.a) * close);
    n = normalize(vec3(n.xy / n.z + lean * 1.25 * mix(1.0, uFlat, smoothstep(2e3, 4e4, dist)), 1.0));
    vec3 N = normalize(E * n.x + Nn * n.y + up * n.z);
    if (uLook > 0.5) alb = pow(ramp((vH - uLo) / (uHi - uLo)), vec3(2.2)) * (0.85 + var * .1 + tn * .4);
    float nl = dot(N, uSun), nv = max(dot(N, V), 0.05), lit;
    // Dusty ground throws light straight back, so a full Moon looks flat and bright to its edge.
    lit = mix(max(nl, 0.0), 1.9 * max(nl, 0.0) / (max(nl, 0.0) + nv + 0.12), 0.45) * smoothstep(-0.03, 0.05, dot(up, uSun) + 0.02);
    float shade = mix(1.0, clamp(s.a * 1.15, 0.45, 1.12), 0.75) * (1.0 + (so.a - .5) * .35 * detail);
    vec3 sky = uHk > 0.0 ? uAirCol * (uBeta * uHk) * 0.55 * day : vec3(0.0);
    vec3 sunC = uHk > 0.0 ? exp(-uBeta * uHk * 0.7 / max(dot(up, uSun) + 0.12, 0.05)) : vec3(1.0);
    vec3 fill = sky * (0.42 + 0.5 * dot(N, up)) + (uHk > 0.0 ? uAirCol * 0.045 * day + vec3(0.016, 0.020, 0.032) : vec3(0.030, 0.034, 0.046) * (.4 + .6 * dot(N, up)) + vec3(.030) * day);
    vec3 c = alb * shade * (sunC * lit * 1.75 + fill);
    #ifdef CITY
      c += pow(texture2D(uNight, g).rgb, vec3(1.6)) * vec3(1.0, .82, .5) * (1.0 - day) * 1.6;
    #endif
    if (dry < 1.0 && uLook < 0.5) {   // sea
      vec4 a = two(uSoil, vT + uTime * vec2(.35, .2), t1, t2), b = texture2D(uSoil, vT / 61.0 - uTime * .006); vec2 wv = ((a.rg - .5) * .30 + (b.rg - .5) * .16) * detail;
      vec3 W = normalize(E * wv.x + Nn * wv.y + up), H2 = normalize(uSun + V); float fr = .03 + .97 * pow(1.0 - max(dot(W, V), 0.0), 5.0);
      vec3 sc = mix(uSeaC, map, .35 * (1.0 - close)) * (sunC * max(dot(W, uSun), 0.0) * 1.6 + sky * .8 + .02) + uSkyC * day * fr + sunC * pow(max(dot(W, H2), 0.0), 220.0) * 2.4 * day;
      c = mix(sc, c, dry);
    }
    if (uGrid > 0.5) { vec2 gl = abs(fract(g * vec2(36., 18.) + .5) - .5) / max(abs(g1) + abs(g2), 1e-9) / vec2(36., 18.); c = mix(c, vec3(1.0, .72, .3), (1.0 - min(min(gl.x, gl.y), 1.0)) * .35); }
    vec4 a = air(-V, max(haze, 0.0) * 0.001, dist < 3000.0 ? 1 : dist < 60000.0 ? 3 : 6);
    gl_FragColor = vec4(tone(c * (1.0 - a.a) + a.rgb), 1.0);
  }`,tt=(e,t,n)=>{let r=new O(new Uint8Array([e,t,n,255]),1,1);return r.needsUpdate=!0,r},nt=async(e,t)=>{if(typeof createImageBitmap>`u`)return new f().loadAsync(e);let n=await fe(e);if(t?.aborted)throw Error(`closed`);let r=new ne(await createImageBitmap(n,{imageOrientation:`flipY`,premultiplyAlpha:`none`,colorSpaceConversion:`none`}));return pe(e),r.flipY=!1,r.needsUpdate=!0,r},rt=async e=>{let t=new Image;t.src=e,await t.decode();let n=document.createElement(`canvas`);n.width=t.naturalWidth,n.height=t.naturalHeight;let r=n.getContext(`2d`,{willReadFrequently:!0});return r.drawImage(t,0,0),r.getImageData(0,0,n.width,n.height).data},Z=e=>new T(...e.map(e=>(e/255)**2.2)),it=(e,t,n)=>{let r=n<=e?0:n>=t?1:(n-e)/(t-e);return r*r*(3-2*r)},at=class{w;phone;maxAniso;scene=new _;ground;air=qe();how;look=0;ex=1;gridOn=!1;busy=0;snap=!1;left=1;ease=1;alt=0xe8d4a51000;skyTex;crag;workers=[];load=[];gen=1;ids=0;map;night=null;white=tt(255,255,255);shared;routeCb=new Map;cur;next=null;spare=[];uvA;M;Q;c0;top;cu=0;cv=0;was=null;v=0;low=0;bakes=0;baked=()=>{};ready;dead=!1;constructor(e,t,n){this.w=e,this.phone=t,this.maxAniso=n;let r=e.kind!==`rock`,i=this.how=ke(e.id,r),a=navigator.hardwareConcurrency||4,o=t||a<=4;this.ground={R:e.R,rough:e.rough,craters:e.craters,dunes:e.dunes??0,clouds:r,seed:e.id.length*97+e.id.charCodeAt(0),land:i.land,sea:i.sea,grids:[]},this.M=o?128:160,this.Q=t?2:3,this.c0=e.kind===`rock`?.5:e.kind===`gas`?150:4e3,this.top=Math.ceil(Math.log2(2.3*e.R/(this.M/2*this.c0))),this.map=tt(...e.tone);let s=this.M+1,c=new Float32Array(s*s*2);for(let e=0,t=0;e<s;e++)for(let n=0;n<s;n++)c[t++]=n/this.M,c[t++]=e/this.M;this.uvA=new w(c,2);let l=e.air;l&&(this.air.uHk.value=l.h,this.air.uBeta.value.set(...l.tau).divideScalar(l.h),this.air.uAirCol.value.set(...l.col),this.air.uMie.value=l.mie),this.air.uRk.value=e.R/1e3;let d=()=>{let e=new O(new Uint8Array([128,128,128,128]),1,1);return e.wrapS=e.wrapT=b,e.magFilter=u,e.minFilter=m,e.generateMipmaps=!0,e.needsUpdate=!0,e},f={soil:d(),crag:d(),sky:d()};f.soil.anisotropy=Math.min(t?2:8,n),f.crag.anisotropy=2,this.skyTex=f.sky,this.crag=f.crag,this.shared={uSoil:{value:f.soil},uCrag:{value:f.crag},uMap:{value:this.map},uNight:{value:this.white},uEx:{value:1},uLook:{value:0},uLo:{value:e.span[0]},uHi:{value:e.span[1]},uTime:{value:0},uKind:{value:e.kind===`star`?2:+(e.kind===`gas`)},uGrid:{value:0},uGain:{value:e.gain??1},uNear:{value:Z(i.near)},uRockC:{value:Z(i.crag)},uSeaC:{value:Z(i.seaCol??[20,30,50])},uSkyC:{value:Z(e.id===`titan`?[214,142,62]:[150,188,224])},uPaint:{value:i.paint},uStrata:{value:i.strata??.12},uRipple:{value:i.ripple??0},uFlat:{value:.8},uVivid:{value:e.kind===`gas`?e.id===`saturn`?.35:1.15:e.kind===`star`?0:i.vivid??.35},uRough:{value:1},...this.air};let p=Math.min(t?4:6,Math.max(2,a-2));this.ready=new Promise(e=>{this.baked=e}),this.bakes=3;for(let e=0;e<p;e++){let t=new Worker(new URL(``+new URL(`terrain.worker-DQjbrmXV.js`,import.meta.url).href,``+import.meta.url),{type:`module`});t.onmessage=t=>{if(this.dead)return;let n=t.data;if(n.t===`loaded`)this.fileCb.get(n.id)?.(n.data),this.fileCb.delete(n.id);else if(n.t===`route`)this.routeCb.get(n.id)?.(n.route),this.routeCb.delete(n.id);else if(n.t===`baked`){let e=f[n.what],t={data:n.data,width:512,height:512};e.dispose(),e.image=t,e.needsUpdate=!0,--this.bakes||this.baked()}else this.load[e]--,this.take(n)},t.onerror=()=>{this.load[e]=0},t.postMessage({t:`world`,ground:this.ground}),this.workers.push(t),this.load.push(0)}[`soil`,`crag`,`sky`].forEach((e,t)=>this.workers[t%p].postMessage({t:`bake`,what:e,soil:i.soil})),this.cur=this.sheet([0,0,1])}async start(e){let t=this.w,n=t=>nt(e+t,this.stop.signal).then(e=>(e.wrapS=b,e.anisotropy=Math.min(8,this.maxAniso),e.generateMipmaps=!0,e)),r=e=>{if(this.dead)return e.dispose();let t=this.map;this.shared.uMap.value=this.map=e,t.dispose()},i=(t,n)=>this.addGrid(e+n,{...t,lon:-180,lat:90,d:360/t.w,wrap:!0,ppd:t.w/360});await Promise.all([n(`${t.id}-s.webp`).then(r),t.s?i(t.s,`${t.id}-hs.webp`):null]),this.sharp=Promise.all([n(`${t.map??t.id}.webp`).then(r),t.h?i(t.h,`${t.id}-h.webp`):null,t.id===`earth`?n(`earth-night.webp`).then(e=>{this.dead||(this.shared.uNight.value=this.night=e)}):null,this.ready]).then(()=>{},()=>{})}sharp=Promise.resolve();static files(e,t){return[`${e.id}-s.webp`,e.s&&`${e.id}-hs.webp`,`${e.map??e.id}.webp`,e.h&&`${e.id}-h.webp`,e.id===`earth`&&`earth-night.webp`].filter(e=>!!e).map(e=>t+e)}fileCb=new Map;fileId=0;stop=new AbortController;file(e,t,n){if(typeof OffscreenCanvas>`u`||typeof createImageBitmap>`u`)return rt(e).then(e=>je(e,t,n));let r=++this.fileId;return fe(e).then(i=>new Promise((a,o)=>{if(pe(e),this.dead)return o(Error(`closed`));this.fileCb.set(r,t=>t?a(t):o(Error(e))),this.workers[r%this.workers.length].postMessage({t:`load`,id:r,blob:i,w:t,h:n})}))}sites=new Set;async near(e,t,n){await Promise.all((this.w.sites??[]).map(async r=>{let i=r.w/r.ppd,a=r.h/r.ppd;this.sites.has(r.id)||t<r.lon-.5||t>r.lon+i+.5||n>r.lat+.5||n<r.lat-a-.5||(this.sites.add(r.id),await this.addGrid(`${e}sites/${this.w.id}-${r.id}.webp`,{...r,d:1/r.ppd,wrap:!1}).catch(()=>this.sites.delete(r.id)))}))}async addGrid(e,t){let n={min:t.min,q:t.q,w:t.w,h:t.h,lon:t.lon,lat:t.lat,d:t.d,wrap:t.wrap,ppd:t.ppd,data:await this.file(e,t.w,t.h)};if(!this.dead){Ae(this.ground,n);for(let e of this.workers)e.postMessage({t:`grid`,grid:n});this.gen++}}height(e,t,n=.5){return Be(this.ground,e,t,n)*this.ex}sea(e,t){return this.ground.sea?(Be(this.ground,e,t,60),ze.v>0):!1}route(e,t,n){let r=Math.random();return new Promise(i=>{this.routeCb.set(r,i),this.workers[0].postMessage({t:`route`,id:r,a:e,b:t,how:n})})}sheet(e){let t=Math.hypot(e[0],e[2]),n=t>1e-6?[e[2]/t,0,-e[0]/t]:[1,0,0],r=[e[1]*n[2]-e[2]*n[1],e[2]*n[0]-e[0]*n[2],e[0]*n[1]-e[1]*n[0]];return{id:++this.ids,gen:this.gen,U:e,E:n,N:r,rings:Array.from({length:this.top+1},(e,t)=>this.ring(t))}}ring(e){let t=this.spare.pop(),n=this.c0*2**e,r=this.M+1,i=this.M*this.Q;if(t)return Object.assign(t,{L:e,cell:n,has:!1,ask:null,fade:0,drawn:!1,hole:`?`}),t.mesh.renderOrder=e,t.mesh.visible=!1,t;let a=new E,o=new Uint16Array(this.M*this.M*6);for(let e of[`pos4`,`to4`]){let t=new w(new Float32Array(r*r*4),4);t.setUsage(S),a.setAttribute(e,t)}a.setAttribute(`uv`,this.uvA),a.setIndex(new w(o,1)),a.boundingSphere=new v(new T,0xe8d4a51000);let s=new O(new Uint8Array((i+1)*(i+1)*4),i+1,i+1);s.magFilter=u,s.minFilter=m,s.generateMipmaps=!0,s.anisotropy=Math.min(this.phone?2:4,this.maxAniso);let c=new C({vertexShader:$e,fragmentShader:et,side:2,defines:this.w.id===`earth`?{CITY:1}:{}});c.uniforms={...this.shared,uSlope:{value:s},uCoarse:{value:s},uAE:{value:new T},uAU:{value:new T},uOrg:{value:new T},uExt:{value:1},uFade:{value:1},uTop:{value:0},uTN:{value:i},uRel:{value:new h},uTile0:{value:new h},uCo:{value:new p}};let l=new D(a,c);return l.frustumCulled=!1,l.matrixAutoUpdate=!1,l.visible=!1,l.renderOrder=e,this.scene.add(l),{L:e,cell:n,cx:0,cy:0,o:[0,0,0],mesh:l,index:o,tex:s,has:!1,ask:null,fade:0,drawn:!1,hole:`?`}}shelve(e){for(let t of e.rings)t.mesh.visible=!1,t.has=!1,this.spare.push(t)}take(e){let t=this.cur.id===e.f?this.cur:this.next?.id===e.f?this.next:null;if(!t||t.gen!==e.gen)return;let n=t.rings[e.L],r=n.mesh.geometry,i=n.mesh.material.uniforms,a=this.M*n.cell;for(let[t,n]of[[`pos4`,e.pos],[`to4`,e.to]]){let e=r.attributes[t];e.array=n,e.needsUpdate=!0}n.tex.image.data=e.tex,n.tex.needsUpdate=!0,n.cx=e.cx,n.cy=e.cy,n.o=e.o,n.has=!0,n.ask=null,i.uAE.value.set(...t.E),i.uAU.value.set(...t.U),i.uOrg.value.set(...e.o),i.uExt.value=a,i.uTop.value=+(n.L===this.top);let o=this.w.kind===`rock`?Qe:Qe*64,s=e=>(e%o+o)%o;i.uTile0.value.set(s((e.cx-this.M/2)*n.cell),s((e.cy-this.M/2)*n.cell))}flat(e,t){let n=t[0]*e.U[0]+t[1]*e.U[1]+t[2]*e.U[2],r=t[0]*e.E[0]+t[1]*e.E[1]+t[2]*e.E[2],i=t[0]*e.N[0]+t[1]*e.N[1]+t[2]*e.N[2],a=Math.hypot(r,i),o=a>1e-12?Math.atan2(a,n)*this.w.R/a:this.w.R;return[r*o,i*o]}cut(e,t){let n=this.M,r=n+1,i=t?t.cx/2-e.cx+n/4+1:0,a=t?t.cy/2-e.cy+n/4+1:0,o=n/2-2,s=t?`${i},${a}`:``;if(s===e.hole)return;e.hole=s;let c=e.index,l=0;for(let e=0;e<n;e++){let s=t&&e>=a&&e<a+o;for(let t=0;t<n;t++){if(s&&t===i){t+=o-1;continue}let n=e*r+t,a=n+r;c[l++]=n,c[l++]=a,c[l++]=n+1,c[l++]=n+1,c[l++]=a,c[l++]=a+1}}e.mesh.geometry.index.needsUpdate=!0,e.mesh.geometry.setDrawRange(0,l)}finest(e,t){let n=Math.log2(Math.max(1e-6,e*.0125*this.ease*(this.phone?1.25:1)/this.c0)),r=Math.ceil(n-.15);return r!==this.low&&Math.abs(n-this.low+.5)<.62&&(r=this.low),t>0&&(r=Math.max(r,Math.ceil(Math.log2(t*.45/(this.M/2*this.c0))))),Math.max(0,Math.min(this.top-1,r))}wants=[];lack(e,t,n,r,i,a=!1){let o=0;for(let s=this.top;s>=r;s--){let r=e.rings[s],c=t/r.cell,l=n/r.cell,u=Math.max(Math.abs(c-r.cx),Math.abs(l-r.cy));if(r.has&&u<11||a&&r.has&&u<this.M*.3)continue;(!r.has||u>this.M*.3)&&o++;let d=[Math.round(c/16)*16,Math.round(l/16)*16];r.ask||this.wants.push({s:e,r,c:d,p:i+(r.has?50-s:100+s)})}return o}pump(){this.wants.sort((e,t)=>t.p-e.p);for(let e of this.wants){let t=e.r.L%this.workers.length;this.load[t]>=2||e.r.ask||(e.r.ask=e.c,this.load[t]++,this.workers[t].postMessage({t:`ring`,f:e.s.id,gen:e.s.gen,L:e.r.L,cx:e.c[0],cy:e.c[1],cell:e.r.cell,M:this.M,Q:this.Q,U:e.s.U,E:e.s.E,N:e.s.N}))}}update(e,t,n,r){let i=this.w.R,a=Math.hypot(...e),o=[e[0]/a,e[1]/a,e[2]/a],s=(e,t)=>Math.max(1.2,t-i-(t-i<i*.4?Be(this.ground,Math.atan2(e[0],e[2])/X,Math.asin(e[1])/X,20)*this.ex:0));this.alt=a-i,this.shared.uEx.value=this.ex,this.shared.uLook.value=this.look,this.shared.uGrid.value=+!!this.gridOn,this.shared.uTime.value=(this.shared.uTime.value+n)%8e3;let c=this.was?Math.hypot(o[0]-this.was[0],o[1]-this.was[1],o[2]-this.was[2])*i/Math.max(n,.004):0;this.was=o,this.v=this.snap?0:Math.max(c,this.v*.9+c*.1);let l=s(o,a),u=this.finest(l,this.v);this.low=this.v<1||u>this.low?u:Math.min(this.low,u);let d=null,f=0;if(r){let e=Math.hypot(...r.cam);d=[r.cam[0]/e,r.cam[1]/e,r.cam[2]/e];let t=this.low;f=this.finest(s(d,e),0),this.low=t}let p=(e,t)=>Math.acos(Math.max(-1,Math.min(1,e[0]*t[0]+e[1]*t[1]+e[2]*t[2])));this.next&&this.next.gen!==this.gen&&(this.shelve(this.next),this.next=null),!this.next&&(this.cur.gen!==this.gen||p(o,this.cur.U)>.6||d&&p(d,this.cur.U)>.9&&p(d,o)<1.3)&&(this.next=this.sheet(d&&p(d,o)<1.3?d:o)),this.wants.length=0;let m=0;if(this.next){let e=this.flat(this.next,o);if(m=this.lack(this.next,...e,this.low,1e3,!0),!m){this.shelve(this.cur),this.cur=this.next,this.next=null;for(let e of this.cur.rings)e.fade=1}}let[h,g]=this.flat(this.cur,o);this.cu=h,this.cv=g;let _=this.lack(this.cur,h,g,this.low,500);this.next||(m=_);let v=this.next??this.cur;if(d&&p(d,v.U)<1.2&&f<this.low){let[e,t]=this.flat(v,d);for(let n=this.low-1;n>=f;n--){let r=v.rings[n],i=e/r.cell,a=t/r.cell;(!r.has||Math.max(Math.abs(i-r.cx),Math.abs(a-r.cy))>9)&&!r.ask&&this.wants.push({s:v,r,c:[Math.round(i/16)*16,Math.round(a/16)*16],p:n})}}else!d&&this.low>0&&!m&&this.lack(this.cur,h,g,this.low-1,0);this.pump(),this.left=m,this.busy=this.wants.length+this.load.reduce((e,t)=>e+t,0),this.draw(e,n)}draw(e,t){let n=this.cur,r=this.M,i=this.w.R,a=Math.hypot(...e),o=Math.min(i-1,i+Math.min(0,this.w.span[0])*this.ex),s=Math.acos(Math.min(1,o/a))*i+Math.acos(Math.min(1,o/(i+Math.max(this.w.span[1],1e3)*this.ex)))*i,c=null,l=!0;for(let i=this.top;i>=0;i--){let a=n.rings[i],o=a.mesh.material.uniforms,u=!c||Math.max(Math.abs(a.cx/2-c.cx),Math.abs(a.cy/2-c.cy))+r/4<=r*.46,d=Math.max(Math.abs(this.cu/a.cell-a.cx),Math.abs(this.cv/a.cell-a.cy))<r*.4;if(l&&a.has&&u&&(d||!c)){let e=+(i>=this.low);a.fade=this.snap||!c?e:e>a.fade?Math.min(1,a.fade+t/.55):Math.max(0,a.fade-t/.35),a.drawn=a.fade>0||!c}else a.fade=0,a.drawn=!1;if(!a.drawn){l=!1,a.mesh.visible=!1,c&&=(this.cut(c,null),null);for(let e=i-1;e>=0;e--){let t=n.rings[e];t.drawn=!1,t.fade=0,t.mesh.visible=!1}break}c&&this.cut(c,a);let f=r*a.cell;a.mesh.visible=!(i>0&&a.cell*r*.25*.8>s&&n.rings[i-1].has&&i>this.low),o.uFade.value=a.fade,o.uRel.value.set(a.cx*a.cell-this.cu,a.cy*a.cell-this.cv),c&&(o.uCoarse.value=c.tex,o.uCo.value.set(.5,(a.cx/2-c.cx)/r+.25,(a.cy/2-c.cy)/r+.25,f)),a.mesh.matrix.makeTranslation(a.o[0]-e[0],a.o[1]-e[1],a.o[2]-e[2]),a.mesh.matrixWorldNeedsUpdate=!0,c=a}c&&this.cut(c,null)}under(e,t){for(let n of this.cur.rings)if(n.drawn&&Math.max(Math.abs(e/n.cell-n.cx),Math.abs(t/n.cell-n.cy))<this.M/2-1)return n;return null}fine(e,t){let n=this.under(...this.flat(this.cur,We(e,t)));return n?(n.fade>=1?40-n.L:39-n.L)+this.cur.id*100:0}surface(e,t){let[n,r]=this.flat(this.cur,We(e,t)),i=this.under(n,r);if(!i)return this.height(e,t);let a=this.M,o=a+1,s=n/i.cell-i.cx+a/2,c=r/i.cell-i.cy+a/2,l=Math.floor(s),u=Math.floor(c),d=s-l,f=c-u,p=i.mesh.geometry.attributes.pos4.array,m=i.mesh.geometry.attributes.to4.array,h=[0,0,0,0],g=(e,t,n)=>{let r=Math.max(Math.abs((e-a/2+i.cx)*i.cell-this.cu),Math.abs((t-a/2+i.cy)*i.cell-this.cv))/(a/2*i.cell),s=Math.max(Math.abs(e/a-.5),Math.abs(t/a-.5))*2,c=i.L===this.top?0:Math.max(it(Je,Ye,r),it(Xe,Ze,s),1-i.fade),l=(t*o+e)*4;for(let e=0;e<4;e++)h[e]+=(p[l+e]*(1-c)+m[l+e]*c)*n};return d+f<=1?(g(l,u,1-d-f),g(l+1,u,d),g(l,u+1,f)):(g(l+1,u+1,d+f-1),g(l+1,u,1-f),g(l,u+1,1-d)),Math.hypot(h[0]+i.o[0],h[1]+i.o[1],h[2]+i.o[2])-this.w.R+h[3]*(this.ex-1)}dispose(){this.stop.abort(),this.dead=!0;for(let e of this.workers)e.terminate();for(let e of[...this.cur.rings,...this.next?.rings??[],...this.spare])e.mesh.removeFromParent(),e.mesh.geometry.dispose(),e.tex.dispose(),e.mesh.material.dispose();this.map.dispose(),this.night?.dispose(),this.white.dispose(),this.skyTex.dispose(),this.shared.uSoil.value.dispose(),this.shared.uCrag.value.dispose()}};function ot(e,t=!1){let n=e[0].index!==null,r=new Set(Object.keys(e[0].attributes)),i=new Set(Object.keys(e[0].morphAttributes)),a={},o={},s=e[0].morphTargetsRelative,c=new E,l=0;for(let u=0;u<e.length;++u){let d=e[u],f=0;if(n!==(d.index!==null))return console.error(`THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index `+u+`. All geometries must have compatible attributes; make sure index attribute exists among all geometries, or in none of them.`),null;for(let e in d.attributes){if(!r.has(e))return console.error(`THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index `+u+`. All geometries must have compatible attributes; make sure "`+e+`" attribute exists among all geometries, or in none of them.`),null;a[e]===void 0&&(a[e]=[]),a[e].push(d.attributes[e]),f++}if(f!==r.size)return console.error(`THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index `+u+`. Make sure all geometries have the same number of attributes.`),null;if(s!==d.morphTargetsRelative)return console.error(`THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index `+u+`. .morphTargetsRelative must be consistent throughout all geometries.`),null;for(let e in d.morphAttributes){if(!i.has(e))return console.error(`THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index `+u+`.  .morphAttributes must be consistent throughout all geometries.`),null;o[e]===void 0&&(o[e]=[]),o[e].push(d.morphAttributes[e])}if(t){let e;if(n)e=d.index.count;else if(d.attributes.position!==void 0)e=d.attributes.position.count;else return console.error(`THREE.BufferGeometryUtils: .mergeGeometries() failed with geometry at index `+u+`. The geometry must have either an index or a position attribute`),null;c.addGroup(l,e,u),l+=e}}if(n){let t=0,n=[];for(let r=0;r<e.length;++r){let i=e[r].index;for(let e=0;e<i.count;++e)n.push(i.getX(e)+t);t+=e[r].attributes.position.count}c.setIndex(n)}for(let e in a){let t=st(a[e]);if(!t)return console.error(`THREE.BufferGeometryUtils: .mergeGeometries() failed while trying to merge the `+e+` attribute.`),null;c.setAttribute(e,t)}for(let e in o){let t=o[e][0].length;if(t!==0){c.morphAttributes=c.morphAttributes||{},c.morphAttributes[e]=[];for(let n=0;n<t;++n){let t=[];for(let r=0;r<o[e].length;++r)t.push(o[e][r][n]);let r=st(t);if(!r)return console.error(`THREE.BufferGeometryUtils: .mergeGeometries() failed while trying to merge the `+e+` morphAttribute.`),null;c.morphAttributes[e].push(r)}}}return c}function st(e){let t,n,r,i=-1,a=0;for(let o=0;o<e.length;++o){let s=e[o];if(t===void 0&&(t=s.array.constructor),t!==s.array.constructor)return console.error(`THREE.BufferGeometryUtils: .mergeAttributes() failed. BufferAttribute.array must be of consistent array types across matching attributes.`),null;if(n===void 0&&(n=s.itemSize),n!==s.itemSize)return console.error(`THREE.BufferGeometryUtils: .mergeAttributes() failed. BufferAttribute.itemSize must be consistent across matching attributes.`),null;if(r===void 0&&(r=s.normalized),r!==s.normalized)return console.error(`THREE.BufferGeometryUtils: .mergeAttributes() failed. BufferAttribute.normalized must be consistent across matching attributes.`),null;if(i===-1&&(i=s.gpuType),i!==s.gpuType)return console.error(`THREE.BufferGeometryUtils: .mergeAttributes() failed. BufferAttribute.gpuType must be consistent across matching attributes.`),null;a+=s.count*n}let o=new t(a),s=new w(o,n,r),c=0;for(let t=0;t<e.length;++t){let r=e[t];if(r.isInterleavedBufferAttribute){let e=c/n;for(let t=0,i=r.count;t<i;t++)for(let i=0;i<n;i++){let n=r.getComponent(t,i);s.setComponent(t+e,i,n)}}else o.set(r.array,c);c+=r.count*n}return i!==void 0&&(s.gpuType=i),s}function ct(e,t=1e-4){t=Math.max(t,2**-52);let n={},r=e.getIndex(),i=e.getAttribute(`position`),a=r?r.count:i.count,o=0,s=Object.keys(e.attributes),c={},l={},u=[],d=[`getX`,`getY`,`getZ`,`getW`],f=[`setX`,`setY`,`setZ`,`setW`];for(let t=0,n=s.length;t<n;t++){let n=s[t],r=e.attributes[n];c[n]=new r.constructor(new r.array.constructor(r.count*r.itemSize),r.itemSize,r.normalized);let i=e.morphAttributes[n];i&&(l[n]||(l[n]=[]),i.forEach((e,t)=>{let r=new e.array.constructor(e.count*e.itemSize);l[n][t]=new e.constructor(r,e.itemSize,e.normalized)}))}let p=t*.5,m=10**Math.log10(1/t),h=p*m;for(let t=0;t<a;t++){let i=r?r.getX(t):t,a=``;for(let t=0,n=s.length;t<n;t++){let n=s[t],r=e.getAttribute(n),o=r.itemSize;for(let e=0;e<o;e++)a+=`${~~(r[d[e]](i)*m+h)},`}if(a in n)u.push(n[a]);else{for(let t=0,n=s.length;t<n;t++){let n=s[t],r=e.getAttribute(n),a=e.morphAttributes[n],u=r.itemSize,p=c[n],m=l[n];for(let e=0;e<u;e++){let t=d[e],n=f[e];if(p[n](o,r[t](i)),a)for(let e=0,r=a.length;e<r;e++)m[e][n](o,a[e][t](i))}}n[a]=o,u.push(o),o++}}let g=e.clone();for(let t in e.attributes){let e=c[t];if(g.setAttribute(t,new e.constructor(e.array.slice(0,o*e.itemSize),e.itemSize,e.normalized)),t in l)for(let e=0;e<l[t].length;e++){let n=l[t][e];g.morphAttributes[t][e]=new n.constructor(n.array.slice(0,o*n.itemSize),n.itemSize,n.normalized)}}return g.setIndex(u),g}function lt(e,t){if(t===0)return console.warn(`THREE.BufferGeometryUtils.toTrianglesDrawMode(): Geometry already defined as triangles.`),e;if(t===2||t===1){let n=e.getIndex();if(n===null){let t=[],r=e.getAttribute(`position`);if(r!==void 0){for(let e=0;e<r.count;e++)t.push(e);e.setIndex(t),n=e.getIndex()}else return console.error(`THREE.BufferGeometryUtils.toTrianglesDrawMode(): Undefined position attribute. Processing not possible.`),e}let r=n.count-2,i=[];if(t===2)for(let e=1;e<=r;e++)i.push(n.getX(0)),i.push(n.getX(e)),i.push(n.getX(e+1));else for(let e=0;e<r;e++)e%2==0?(i.push(n.getX(e)),i.push(n.getX(e+1)),i.push(n.getX(e+2))):(i.push(n.getX(e+2)),i.push(n.getX(e+1)),i.push(n.getX(e)));i.length/3!==r&&console.error(`THREE.BufferGeometryUtils.toTrianglesDrawMode(): Unable to generate correct amount of triangles.`);let a=e.clone();return a.setIndex(i),a.clearGroups(),a}return console.error(`THREE.BufferGeometryUtils.toTrianglesDrawMode(): Unknown draw mode:`,t),e}var Q=Math.PI/180,ut=null,dt=e=>ut??=Promise.all([fetch(e+`stars.bin`).then(e=>e.arrayBuffer()),fetch(e+`stars.json`).then(e=>e.json())]).then(([e,t])=>({n:e.byteLength/24,f:new Float32Array(e),names:t})),ft=e=>{let t=4600*(1/(.92*e+1.7)+1/(.92*e+.62))/100;return[t<=66?1:Math.min(1,1.2929*(t-60)**-.1332),t<=66?Math.max(0,Math.min(1,.39*Math.log(t)-.6318)):Math.min(1,1.1299*(t-60)**-.0755),t>=66?1:t<=19?0:Math.max(0,Math.min(1,.5432*Math.log(t-10)-1.1963))]},$=(e,t)=>{let n=Math.cos(t*Q);return[n*Math.cos(e*Q),n*Math.sin(e*Q),Math.sin(t*Q)]},pt=class{w;auFromSun;back=new _;veil;turn=new o;sun;glow;rays;hang=null;star=null;moons=[];milky;constructor(e,n,i,o,s,c){this.w=e,this.auFromSun=o,this.back.add(this.turn);let u=(e,t)=>new D(e,t);this.milky=u(new l(5,48,32),new le({side:1,depthWrite:!1,depthTest:!1,color:0}));let d=$(192.8595,27.1284),m=$(266.405,-28.9362),g=new T(...d),_=new T(...m).normalize(),v=new T().crossVectors(_,g);this.milky.matrixAutoUpdate=!1,this.milky.matrix.makeBasis(_,g,v),this.turn.add(this.milky),new f().load(n+`sky.webp`,e=>{e.colorSpace=a,this.milky.material.map=e,this.milky.material.color.setScalar(2.2),this.milky.material.needsUpdate=!0}),dt(n).then(e=>{let t=new Float32Array(e.n*3),n=new Float32Array(e.n*4);for(let r=0;r<e.n;r++){let i=r*6,a=$(e.f[i],e.f[i+1]),o=ft(e.f[i+4]);t.set([a[0]*4,a[1]*4,a[2]*4],r*3),n.set([...o,e.f[i+3]],r*4)}let r=new E;r.setAttribute(`position`,new w(t,3)),r.setAttribute(`c`,new w(n,4)),this.star=new C({transparent:!0,depthTest:!1,depthWrite:!1,blending:2,uniforms:{uPx:{value:devicePixelRatio},uDim:{value:1}},vertexShader:`attribute vec4 c; uniform float uPx; varying vec4 v; void main(){ float b = pow(10., -.4 * (c.w - 2.)); v = vec4(c.rgb, clamp(b * 1.1, .10, 1.)); gl_PointSize = uPx * clamp(1.5 + 1.9 * pow(b, .42), 1.6, 9.); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,fragmentShader:`varying vec4 v; uniform float uDim; void main(){ float d = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(mix(v.rgb, vec3(1.), .35) * v.a * (exp(-d * d * 5.) * 1.25 * uDim), 1.); }`});let i=new ie(r,this.star);i.frustumCulled=!1,i.renderOrder=1,this.turn.add(i)});let y=e=>{let t=document.createElement(`canvas`);t.width=t.height=128;let n=t.getContext(`2d`),r=n.createRadialGradient(64,64,0,64,64,64);return e.forEach(([e,t])=>r.addColorStop(e,t)),n.fillStyle=r,n.fillRect(0,0,128,128),new ae(t)},b=()=>{let e=document.createElement(`canvas`);e.width=e.height=256;let t=e.getContext(`2d`);t.translate(128,128),t.globalCompositeOperation=`lighter`;for(let e=0;e<12;e++){let n=e%3==0?126:62+e%5*9,r=t.createLinearGradient(0,0,n,0);r.addColorStop(0,`rgba(255,246,228,.7)`),r.addColorStop(.25,`rgba(255,236,205,.16)`),r.addColorStop(1,`rgba(255,220,180,0)`),t.fillStyle=r,t.rotate(Math.PI/6),t.beginPath(),t.moveTo(0,-2.4),t.lineTo(n,0),t.lineTo(0,2.4),t.fill()}return new ae(e)},x=(e,t)=>{let n=new ee(new de({map:e,transparent:!0,depthTest:!1,depthWrite:!1,blending:2,opacity:t}));return n.renderOrder=3,this.back.add(n),n};if(this.glow=x(y([[0,`rgba(255,240,214,.95)`],[.08,`rgba(255,226,180,.42)`],[.3,`rgba(255,206,150,.10)`],[1,`rgba(255,190,130,0)`]]),1),this.rays=x(b(),0),this.sun=x(y([[0,`#fff`],[.62,`#fffdf4`],[.74,`rgba(255,240,205,.5)`],[1,`rgba(255,220,160,0)`]]),1),e.hang){let t=r(e.hang[0]),i=Math.max(t.R/e.hang[1],.004)*3,a=new C({uniforms:{m:{value:null},s:{value:new T(0,0,1)},on:{value:0}},vertexShader:`varying vec2 u; varying vec3 n; void main(){ u = uv; n = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,fragmentShader:`uniform sampler2D m; uniform vec3 s; uniform float on; varying vec2 u; varying vec3 n; void main(){ vec3 c = pow(texture2D(m, u).rgb, vec3(2.2)) * (smoothstep(-.05, .8, dot(normalize(n), s)) * 1.05 + .0015); gl_FragColor = vec4(pow(c * on, vec3(1. / 2.2)), 1.); }`});this.hang=new D(new l(i,48,32),a),this.hang.position.set(0,0,3).applyAxisAngle(new T(0,1,0),0),this.hang.rotation.y=Math.PI,this.hang.renderOrder=2,this.back.add(this.hang),new f().load(`${n}${t.id}-s.webp`,e=>{a.uniforms.m.value=e,a.uniforms.on.value=1}),t.ring&&new f().load(n+t.ring.file,e=>{let n=mt(t.ring.r0/t.R*i,t.ring.r1/t.R*i),r=new D(n,new le({map:e,transparent:!0,side:2,opacity:.9}));r.rotation.x=Math.PI/2+.006,r.renderOrder=3,this.hang.add(r)})}let te=e.hang&&e.id!==`earth`&&e.id!==`moon`?e.hang[0]:e.id;for(let r of t)if(r.hang?.[0]===te&&r.id!==e.id&&e.id!==`earth`){let t=new C({transparent:!0,depthTest:!1,depthWrite:!1,uniforms:{m:{value:null},s:{value:new T(0,0,1)},on:{value:0},dim:{value:1}},vertexShader:`varying vec2 u; varying vec3 n; void main(){ u = uv; n = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,fragmentShader:`uniform sampler2D m; uniform vec3 s; uniform float on, dim; varying vec2 u; varying vec3 n; void main(){ float l = smoothstep(-.05, .7, dot(normalize(n), s)); vec3 c = pow(texture2D(m, u).rgb, vec3(2.2)) * l * 1.05; gl_FragColor = vec4(pow(c, vec3(1. / 2.2)), on * dim * max(l, .25)); }`}),i=new D(new l(1,24,16),t);i.renderOrder=2,i.visible=!1,this.back.add(i),this.moons.push({o:r,b:i,far:e.hang&&te!==e.id?e.hang[1]:0}),new f().load(`${n}${r.id}-s.webp`,e=>{t.uniforms.m.value=e,t.uniforms.on.value=1,i.visible=!0})}let ne=s.glow??[0,0,0],re=s.aurora??[0,0,0],S=s.clouds;this.veil=new D(new E().setAttribute(`position`,new w(new Float32Array([-1,-1,0,3,-1,0,-1,3,0]),3)),new C({uniforms:{...i,uInv:{value:new oe},uPic:{value:c},uGlow:{value:new T(...ne)},uAur:{value:new T(...re)},uCl:{value:new p(S?.cover??0,S?.alt??1,S?.size??1,S?.wisp??0)},uClC:{value:new T(...S?.col??[1,1,1])},uT:{value:0},uE:{value:new T},uN:{value:new T},uDrift:{value:new h},uStorm:{value:0}},transparent:!0,depthWrite:!1,blending:5,blendSrc:201,blendDst:205,vertexShader:`varying vec2 v; void main(){ v = position.xy; gl_Position = vec4(position.xy, 0.9999999, 1.0); }`,fragmentShader:`precision highp float; varying vec2 v; uniform mat4 uInv; ${Ge}
        uniform sampler2D uPic; uniform vec3 uGlow, uAur, uClC, uE, uN; uniform vec4 uCl; uniform float uT, uStorm; uniform vec2 uDrift;
        // How thick the cloud is over one spot: two sizes of lump, pushed about by a third.
        float cloud(vec2 p, vec2 a, vec2 b){ vec2 w = (textureGrad(uPic, p * .21 + uT * .0004, a * .21, b * .21).bg - .5) * .5; vec4 x = textureGrad(uPic, p + w + uT * .0012, a, b), y = textureGrad(uPic, p * 3.7 - w * 2. + uT * .003, a * 3.7, b * 3.7); return mix(x.r * .72 + y.r * .28, x.g * .6 + y.g * .4, uCl.w); }
        void main(){
          vec4 h = uInv * vec4(v, 0.5, 1.0); vec3 rd = normalize(h.xyz / h.w); float el = dot(rd, uCamUp), day = smoothstep(-.16, .10, dot(uCamUp, uSun)), g = max(dot(rd, uSun), 0.); vec4 a = air(rd, 1e9, 10);
          vec3 c = a.rgb; float al = a.a;
          float under = uCl.x * (1. - smoothstep(uCl.y * .7, uCl.y, uAltk));
          if (under > 0. && el > .004) {
            float t = (uCl.y - uAltk) / (el + .035); vec2 p = (vec2(dot(rd, uE), dot(rd, uN)) * t + uDrift) / (26. * uCl.z); p.x *= mix(1., .45, uCl.w);
            vec2 d1 = dFdx(p), d2 = dFdy(p); float n = cloud(p, d1, d2), lo = 1. - uCl.x, d = smoothstep(lo * .55 + .22, lo * .55 + .50, n) * smoothstep(.004, .10, el);
            // Lit from the side the Sun is on: thin edges glow, thick middles go dark.
            vec2 to = vec2(dot(uSun, uE), dot(uSun, uN)) * .035; float n2 = cloud(p + to, d1, d2), lift = clamp((n - n2) * 5. + .55, 0., 1.);
            vec3 sunC = uHk > 0. ? exp(-uBeta * uHk * .8 / max(dot(uCamUp, uSun) + .14, .06)) : vec3(1.);
            vec3 k = uClC * (sunC * (.42 + .75 * lift + 1.6 * pow(g, 24.) * (1. - d * .6)) + uAirCol * uBeta * uHk * .5) * (1.05 - .45 * d) * (day * .98 + .012);
            float haze = exp(-t * .012 * mix(1., .4, uCl.w)), m = d * haze * under / max(uCl.x, .01) * mix(.95, .62, uCl.w); c = mix(c, k, m); al = mix(al, 1., m);
          }
          // Worlds without air still shine a little at the edge: dust thrown up off the ground, and gas leaking away.
          float rim = exp(-max(el + .02, 0.) * 9.) * smoothstep(-.12, .0, el) * exp(-uAltk * .004); c += uGlow * rim * (.35 + 1.7 * pow(g, 5.) + .5 * day); al = max(al, dot(uGlow, vec3(.4)) * rim * .5);
          if (uAur.x + uAur.y > 0. && el > 0.) { float x = atan(dot(rd, uE), dot(rd, uN)); vec2 q = vec2(x * 1.6 + uT * .004, .3); float n = texture2D(uPic, q).r + (texture2D(uPic, q * 3.1 + uT * .006).g - .5) * .7, base = .10 + n * .22, ray = texture2D(uPic, vec2(x * 7. + uT * .01, .7)).g; float k = smoothstep(base - .02, base + .03, el) * exp(-(el - base) * 6.5) * smoothstep(.42, .72, n) * (.45 + .8 * ray); c += mix(uAur, uAur.brg, clamp((el - base) * 2.6, 0., 1.)) * k * .55 * (1.25 - day * .5) * exp(-uAltk * .003); }
          c *= .92; c = (c * (2.51 * c + .03)) / (c * (2.43 * c + .59) + .14); c = pow(clamp(c, 0., 1.), vec3(1. / 2.2)); gl_FragColor = vec4(c, clamp(al * 1.2 + max(c.r, max(c.g, c.b)) * (uHk > 0. ? .9 : .5), 0., 1.));
        }`})),this.veil.frustumCulled=!1,this.veil.renderOrder=50,this.veil.visible=!!e.air||!!s.glow||!!s.aurora}update(e,t,r,i,a,o,s,c,l){let u=this.veil.material.uniforms;u.uT.value+=o,u.uE.value.set(...s),u.uN.value.set(...c),u.uDrift.value.set(...l);for(let e of this.moons){let n=e.o.hang[1],i=r/(e.o.day/24)*Math.PI*2+e.o.name.length*1.9,o=Math.sin(i)*n,s=e.far+Math.cos(i)*n*(e.far?-1:1),c=Math.hypot(o,s);e.b.position.set(o,.03*n*Math.sin(i*.5+n),s).normalize().multiplyScalar(3.2),e.b.scale.setScalar(Math.max(e.o.R/c,.0075)*3.2),e.b.material.uniforms.s.value.copy(t),e.b.material.uniforms.dim.value=1-a*.55}let d=n(this.w,r);this.turn.matrixAutoUpdate=!1,this.turn.matrix.set(...d[0],0,...d[1],0,...d[2],0,0,0,0,1),this.turn.matrixWorldNeedsUpdate=!0,this.milky.material.color.setScalar(3.6*(1-a*.9)*i),this.star&&(this.star.uniforms.uDim.value=Math.max(0,1-a*1.6)*i);let f=Math.max(.5/Math.max(this.auFromSun,.3),.045)*.06;this.sun.position.copy(t).multiplyScalar(3.5),this.glow.position.copy(this.sun.position),this.sun.scale.setScalar(f*7),this.glow.scale.setScalar(Math.min(3.6,1.1+1.5/this.auFromSun));let p=this.w.kind!==`star`;this.sun.visible=this.glow.visible=this.rays.visible=p,this.rays.position.copy(this.sun.position),this.rays.scale.setScalar(Math.min(1.5,.55+.6/this.auFromSun)),this.rays.material.opacity=.75*(1-Math.min(1,a*1.2)),this.hang&&this.hang.material.uniforms.s.value.copy(t),this.veil.material.uniforms.uInv.value.multiplyMatrices(new oe().extractRotation(e.matrixWorld),e.projectionMatrixInverse)}static toBody(t,r,i,a){return e(n(t,r),$(i,a))}};function mt(e,t){let n=new s(e,t,180,1),r=n.attributes.position,i=n.attributes.uv;for(let n=0;n<r.count;n++)i.setXY(n,(Math.hypot(r.getX(n),r.getY(n))-e)/(t-e),.5);return n}export{ft as a,lt as c,nt as d,Ee as f,mt as i,at as l,A as m,$ as n,ot as o,Te as p,dt as r,ct as s,pt as t,We as u};