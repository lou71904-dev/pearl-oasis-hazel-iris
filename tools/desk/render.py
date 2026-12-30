"""Renders the parts of the mission control desk: screens, plates, push-buttons, props. python render.py OUT"""
import bpy, math, sys, random
from mathutils import Vector
OUT=sys.argv[-1]
C=bpy.context
def reset(w,h,ow,oh,cx=0,cy=0,pitch=0,samples=96):
    bpy.ops.wm.read_factory_settings(use_empty=True); s=C.scene; s.render.engine='CYCLES'; s.cycles.samples=samples; s.cycles.use_denoising=True; s.cycles.device='CPU'
    s.render.film_transparent=True; s.render.resolution_x=w; s.render.resolution_y=h; s.render.image_settings.file_format='PNG'; s.render.image_settings.color_mode='RGBA'; s.view_settings.view_transform='AgX'; s.view_settings.look='AgX - Medium High Contrast'
    c=bpy.data.cameras.new('c'); c.type='ORTHO'; c.ortho_scale=max(ow,oh); o=bpy.data.objects.new('c',c); s.collection.objects.link(o); r=math.radians(pitch)
    o.location=(cx,cy-math.sin(r)*20,math.cos(r)*20) ; o.rotation_euler=(r,0,0); s.camera=o
    wd=bpy.data.worlds.new('w'); s.world=wd; wd.use_nodes=True; wd.node_tree.nodes['Background'].inputs[0].default_value=(.42,.5,.55,1); wd.node_tree.nodes['Background'].inputs[1].default_value=.35
    def area(x,y,z,sz,e,col=(1,1,1)):
        l=bpy.data.lights.new('l','AREA'); l.size=sz; l.energy=e; l.color=col; k=bpy.data.objects.new('l',l); s.collection.objects.link(k); k.location=(x,y,z); k.rotation_euler=(Vector((cx,cy,0))-k.location).to_track_quat('-Z','Y').to_euler()
    return area
def mat(name,col,rough=.5,metal=0,wear=0,emit=None,coat=0,bump=.0,scale=8):
    m=bpy.data.materials.new(name); m.use_nodes=True; n=m.node_tree; b=n.nodes['Principled BSDF']; b.inputs['Base Color'].default_value=(*col,1); b.inputs['Roughness'].default_value=rough; b.inputs['Metallic'].default_value=metal; b.inputs['Coat Weight'].default_value=coat; b.inputs['Coat Roughness'].default_value=.12
    if emit: b.inputs['Emission Color'].default_value=(*emit[0],1); b.inputs['Emission Strength'].default_value=emit[1]
    L=n.links; N=n.nodes.new
    if bump:
        t=N('ShaderNodeTexNoise'); t.inputs['Scale'].default_value=scale*22; t.inputs['Detail'].default_value=5; bp=N('ShaderNodeBump'); bp.inputs['Strength'].default_value=bump; bp.inputs['Distance'].default_value=.02; L.new(t.outputs['Fac'],bp.inputs['Height']); L.new(bp.outputs['Normal'],b.inputs['Normal'])
    if wear:
        # paint rubbed off the corners: bare metal where the surface is sharply convex, broken up with noise
        g=N('ShaderNodeNewGeometry'); bv=N('ShaderNodeBevel'); bv.inputs['Radius'].default_value=.035; bv.samples=8; dt=N('ShaderNodeVectorMath'); dt.operation='DOT_PRODUCT'; L.new(g.outputs['Normal'],dt.inputs[0]); L.new(bv.outputs['Normal'],dt.inputs[1])
        inv=N('ShaderNodeMath'); inv.operation='SUBTRACT'; inv.inputs[0].default_value=1; L.new(dt.outputs['Value'],inv.inputs[1])
        t=N('ShaderNodeTexNoise'); t.inputs['Scale'].default_value=scale; t.inputs['Detail'].default_value=8; mu=N('ShaderNodeMath'); mu.operation='MULTIPLY'; L.new(inv.outputs[0],mu.inputs[0]); L.new(t.outputs['Fac'],mu.inputs[1])
        r=N('ShaderNodeValToRGB'); r.color_ramp.elements[0].position=.02/wear; r.color_ramp.elements[1].position=.05/wear; L.new(mu.outputs[0],r.inputs[0])
        t2=N('ShaderNodeTexNoise'); t2.inputs['Scale'].default_value=scale*.35; t2.inputs['Detail'].default_value=9; t2.inputs['Roughness'].default_value=.7; r2=N('ShaderNodeValToRGB'); r2.color_ramp.elements[0].position=.3; r2.color_ramp.elements[1].position=.75; r2.color_ramp.elements[0].color=(*[c*.72 for c in col],1); r2.color_ramp.elements[1].color=(*[min(1,c*1.12) for c in col],1); L.new(t2.outputs['Fac'],r2.inputs[0])
        mx=N('ShaderNodeMix'); mx.data_type='RGBA'; L.new(r.outputs[0],mx.inputs['Factor']); L.new(r2.outputs[0],mx.inputs[6]); mx.inputs[7].default_value=(.55,.54,.5,1); L.new(mx.outputs[2],b.inputs['Base Color']); L.new(r.outputs[0],b.inputs['Metallic'])
    return m
def box(x,y,z,w,h,d,m,bev=.05,seg=4):
    bpy.ops.mesh.primitive_cube_add(size=1,location=(x,y,z+d/2)); o=C.object; o.scale=(w,h,d); bpy.ops.object.transform_apply(scale=True)
    if bev: b=o.modifiers.new('b','BEVEL'); b.width=bev; b.segments=seg; b.limit_method='NONE'
    o.data.materials.append(m); bpy.ops.object.shade_smooth(); return o
def rr(w,h,r,n=10):
    p=[]
    for cx,cy,a in ((w/2-r,h/2-r,0),(-w/2+r,h/2-r,90),(-w/2+r,-h/2+r,180),(w/2-r,-h/2+r,270)):
        for i in range(n+1): t=math.radians(a+90*i/n); p.append((cx+r*math.cos(t),cy+r*math.sin(t)))
    return p
def rings(steps,m,cap=None):
    """Loft rounded rectangles: steps of (w,h,r,z)."""
    v=[];f=[]; K=None
    for w,h,r,z in steps:
        q=rr(w,h,r); K=len(q); v+=[(x,y,z) for x,y in q]
    for i in range(len(steps)-1):
        for j in range(K): a=i*K+j; b=i*K+(j+1)%K; f.append((a,b,b+K,a+K))
    if cap is not None: f.append(tuple(range((len(steps)-1)*K,len(steps)*K)))
    me=bpy.data.meshes.new('r'); me.from_pydata(v,[],f); me.materials.append(m)
    if cap is not None: me.materials.append(cap); me.polygons[-1].material_index=1
    for p in me.polygons: p.use_smooth=len(p.vertices)==4
    o=bpy.data.objects.new('r',me); C.scene.collection.objects.link(o); bpy.context.view_layer.objects.active=o
    return o
def screw(x,y,z,m,dark,r=.075):
    bpy.ops.mesh.primitive_cylinder_add(radius=r,depth=.05,location=(x,y,z+.02),vertices=40); o=C.object; b=o.modifiers.new('b','BEVEL'); b.width=.014; b.segments=3; o.data.materials.append(m); a=random.random()*3.1
    bpy.ops.mesh.primitive_cube_add(size=1,location=(x,y,z+.046)); s=C.object; s.scale=(r*1.7,r*.26,.012); s.rotation_euler[2]=a; s.data.materials.append(dark)
def go(n): C.scene.render.filepath=f'{OUT}/{n}.png'; bpy.ops.render.render(write_still=True); print('done',n,flush=True)
ENAMEL=(.235,.30,.265)
def std(area): area(-3,5,6,4,520,(1,.96,.88)); area(5,1,4,3,110,(.6,.78,1)); area(0,-5,3,4,60,(1,.6,.35))
random.seed(4)
what=[a for a in sys.argv if a.startswith('only=')]; what=what[0][5:].split(',') if what else ['screen','plate','keys','desk','props']
if 'screen' in what:
    # 100 px to a unit, drawn at double size
    a=reset(960,720,4.8,3.6); std(a); hous=mat('h',(.30,.335,.30),.42,0,wear=1.2,bump=.12); blk=mat('b',(.012,.013,.013),.34,bump=.05); gl=mat('g',(.004,.007,.006),.08,coat=1); st=mat('s',(.6,.6,.58),.25,1); dk=mat('d',(.01,.01,.01),.6)
    rings([(4.7,3.5,.16,-.5),(4.7,3.5,.16,.0),(4.62,3.42,.15,.09),(4.5,3.3,.14,.12),(4.24,3.04,.2,.12),(4.18,2.98,.2,.1)],hous)
    rings([(4.2,3.0,.2,.1),(4.16,2.96,.2,.13),(4.08,2.88,.2,.13),(3.86,2.66,.26,-.07)],blk,gl)
    for x in (-2.24,2.24):
        for y in (-1.64,1.64): screw(x,y,.11,st,dk,.052)
    go('screen')
if 'plate' in what:
    a=reset(720,480,3.6,2.4); std(a); en=mat('e',tuple(c*.82 for c in ENAMEL),.44,0,wear=1.3,bump=.14); st=mat('s',(.6,.6,.58),.25,1); dk=mat('d',(.01,.01,.01),.6)
    rings([(3.52,2.32,.1,-.1),(3.52,2.32,.1,.0),(3.46,2.26,.09,.05),(3.3,2.1,.07,.05),(3.27,2.07,.07,.025)],en,en)
    for x in (-1.5,1.5):
        for y in (-.9,.9): screw(x,y,.025,st,dk)
    go('plate')
if 'keys' in what:
    for name,col in dict(amber=(1,.46,.03),green=(.10,.80,.16),red=(1,.055,.015),blue=(.08,.42,1),white=(1,.86,.6)).items():
        for on in (0,1):
            a=reset(320,240,1.6,1.2,samples=64); std(a); C.scene.view_settings.view_transform='Standard'; C.scene.view_settings.look='None'; C.scene.view_settings.exposure=-.55; blk=mat('b',(.014,.015,.016),.4,bump=.06)
            c=tuple(x*.16+.012 for x in col); cap=mat('c',c if not on else col,.26,coat=.7,emit=(col,.95) if on else (col,.03)); side=mat('sd',tuple(x*.5 for x in c),.3,emit=(col,1.2) if on else None)
            rings([(1.56,1.16,.09,-.2),(1.56,1.16,.09,.03),(1.52,1.12,.085,.07),(1.36,.96,.07,.07),(1.33,.93,.07,.0)],blk)
            rings([(1.28,.88,.07,0),(1.28,.88,.07,.12),(1.24,.84,.06,.165),(1.12,.72,.05,.175),(1.08,.68,.05,.165)],side,cap)
            p=rings([(1.24,.84,.06,.166),(1.12,.72,.05,.176),(1.08,.68,.05,.166)],cap,cap); go(f'key-{name}-{"on" if on else "off"}')
if 'desk' in what:
    a=reset(1600,640,8,3.2); a(-3,5,6,5,1300,(1,.96,.88)); a(5,2,5,4,260,(.6,.78,1)); en=mat('e',ENAMEL,.46,0,wear=.9,bump=.16,scale=3.2); rub=mat('r',(.02,.021,.022),.55,bump=.3); tr=mat('t',(.5,.5,.48),.3,1)
    box(0,.2,-.6,12,2.9,.6,en,.09); box(0,-1.42,-.6,12,.36,.78,rub,.15,8); box(0,1.52,-.6,12,.07,.66,tr,.02)
    go('desk')
if 'props' in what:
    # stand on the desk, seen from a little above
    def stand(w,h,ow,oh,cz):
        reset(w,h,ow,oh,samples=128); s=C.scene; o=s.camera; r=math.radians(76); o.location=(0,-20*math.sin(r),20*math.cos(r)+cz); o.rotation_euler=(r,0,0)
        def L(x,y,z,sz,e,col):
            l=bpy.data.lights.new('l','AREA'); l.size=sz; l.energy=e; l.color=col; k=bpy.data.objects.new('l',l); s.collection.objects.link(k); k.location=(x,y,z); k.rotation_euler=(Vector((0,0,cz))-k.location).to_track_quat('-Z','Y').to_euler()
        L(-3,-4,5,2.5,420,(1,.95,.86)); L(4,-1,3,2,140,(.55,.75,1)); L(0,4,3,2,200,(1,.5,.25))
    stand(360,360,1.5,1.5,.5); cer=mat('c',(.75,.72,.66),.22,coat=.6); red=mat('r',(.62,.09,.03),.3,coat=.6); cof=mat('k',(.03,.012,.005),.1)
    bpy.ops.mesh.primitive_cylinder_add(radius=.4,depth=.92,location=(-.08,0,.46),vertices=96); o=C.object; o.modifiers.new('s','SOLIDIFY').thickness=.045; bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='DESELECT'); bpy.ops.object.mode_set(mode='OBJECT')
    top=[p for p in o.data.polygons if p.normal.z>.9][0]; top.select=True; bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.delete(type='ONLY_FACE'); bpy.ops.object.mode_set(mode='OBJECT'); b=o.modifiers.new('b','BEVEL'); b.width=.02; b.segments=4; o.data.materials.append(cer); bpy.ops.object.shade_auto_smooth()
    bpy.ops.mesh.primitive_cylinder_add(radius=.36,depth=.02,location=(-.08,0,.8),vertices=64); C.object.data.materials.append(cof)
    bpy.ops.mesh.primitive_torus_add(major_radius=.24,minor_radius=.05,location=(.37,0,.46),rotation=(math.pi/2,0,0),major_segments=64,minor_segments=24); C.object.data.materials.append(cer)
    # Mars on the front
    bpy.ops.mesh.primitive_cylinder_add(radius=.405,depth=.2,location=(-.08,0,.2),vertices=96); C.object.data.materials.append(red)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=.17,location=(-.08,-.27,.56),segments=48,ring_count=24); m=mat('mars',(.7,.16,.05),.5,wear=.01,scale=5); C.object.data.materials.append(m); bpy.ops.object.shade_smooth()
    go('mug')
    stand(360,640,1.8,3.2,1.4); blk=mat('b',(.02,.021,.022),.4); ch=mat('ch',(.6,.6,.6),.22,1); led=mat('l',(1,.1,.02),.3,emit=((1,.08,.02),8))
    bpy.ops.mesh.primitive_cylinder_add(radius=.36,depth=.12,location=(.25,0,.06),vertices=64); o=C.object; b=o.modifiers.new('b','BEVEL'); b.width=.04; b.segments=5; o.data.materials.append(blk); bpy.ops.object.shade_auto_smooth()
    cu=bpy.data.curves.new('g','CURVE'); cu.dimensions='3D'; cu.bevel_depth=.045; sp=cu.splines.new('BEZIER'); sp.bezier_points.add(2)
    for q,(c,l,r) in zip(sp.bezier_points,(((.25,0,.1),(.25,0,-.3),(.25,0,.9)),((-.02,-.1,2.05),(.28,-.06,1.7),(-.2,-.12,2.3)),((-.42,-.2,2.12),(-.3,-.17,2.32),(-.5,-.22,1.95)))): q.co=c; q.handle_left=l; q.handle_right=r
    o=bpy.data.objects.new('g',cu); C.scene.collection.objects.link(o); cu.materials.append(ch)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=.15,location=(-.47,-.22,2.0),segments=32,ring_count=16); o=C.object; o.scale=(1,1,1.5); o.rotation_euler=(0,.5,0); o.data.materials.append(blk); bpy.ops.object.shade_smooth()
    bpy.ops.mesh.primitive_uv_sphere_add(radius=.05,location=(.25,-.33,.13),segments=24,ring_count=12); C.object.data.materials.append(led)
    go('mic')
