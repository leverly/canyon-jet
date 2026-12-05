"""Canyon rock kit and bank vegetation, Blender 4.5 -> glTF.

Axes: +Y forward is irrelevant here; all roots sit at z=0 (ground/waterline).
Run: blender -b -P build_nature.py
"""
import bpy, bmesh, math, os, random
from mathutils import Vector, noise

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "app", "assets")
os.makedirs(OUT, exist_ok=True)
random.seed(7)


def srgb(hexstr):
    h = hexstr.lstrip("#")
    c = [int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)]
    return tuple((v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4) for v in c)


def make_mat(name, hexcol, rough=0.7, metal=0.0, emission=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*srgb(hexcol), 1.0)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if emission:
        b.inputs["Emission Color"].default_value = (*srgb(hexcol), 1.0)
        b.inputs["Emission Strength"].default_value = emission
    return m


def vcol_mat(name, rough=0.86):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    attr = nt.nodes.new("ShaderNodeVertexColor")
    attr.layer_name = "Col"
    nt.links.new(attr.outputs["Color"], b.inputs["Base Color"])
    b.inputs["Roughness"].default_value = rough
    return m


def mesh_obj(name, verts, faces, mat):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.validate(); me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    ob.data.materials.append(mat)
    bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me); bm.free()
    return ob


def cyl_between(name, p1, p2, r1, r2, mat, verts=7):
    a, b = Vector(p1), Vector(p2)
    d = b - a
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r1, radius2=r2, depth=d.length,
                                    location=(a + b) / 2)
    ob = bpy.context.object
    ob.name = name
    ob.rotation_euler = d.to_track_quat("Z", "Y").to_euler()
    ob.data.materials.append(mat)
    return ob


def sphere(name, r, loc, mat, scale=(1, 1, 1), subdiv=2, smooth=True):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=subdiv, radius=r, location=loc)
    ob = bpy.context.object
    ob.name = name
    ob.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    ob.data.materials.append(mat)
    if not smooth:
        for p in ob.data.polygons:
            p.use_smooth = False
    return ob


def floor_to_zero(objs):
    lo = min((ob.matrix_world @ Vector(c)).z for ob in objs for c in ob.bound_box)
    for ob in objs:
        ob.location.z -= lo


# ---------------------------------------------------------------- rocks
ROCK_LIT = srgb("#bc9072")
ROCK_MID = srgb("#89504b")
ROCK_SHADOW = srgb("#49211e")
ROCK_WET = srgb("#33221f")


def lerp3(a, b, t):
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))


def make_rock(name, radius, seed, squash=0.72, strata=9.0):
    rnd = random.Random(seed)
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=radius, location=(0, 0, 0))
    ob = bpy.context.object
    ob.name = name
    me = ob.data
    # displace each vertex along its normal-ish direction
    for v in me.vertices:
        d = v.co.normalized()
        n = noise.noise(v.co * (1.6 / radius) + Vector((seed * 3.1, seed * 1.7, seed * 2.3)))
        n2 = noise.noise(v.co * (5.0 / radius) + Vector((seed * 7.0, 0, 0)))
        v.co += d * (radius * (0.20 * n + 0.07 * n2))
    # squash and cut a flat base
    for v in me.vertices:
        v.co.z *= squash
        if v.co.z < -radius * squash * 0.62:
            v.co.z = -radius * squash * 0.62 + (v.co.z + radius * squash * 0.62) * 0.25
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    # vertex colour strata
    me = ob.data
    col = me.color_attributes.new(name="Col", type="FLOAT_COLOR", domain="POINT")
    zs = [v.co.z for v in me.vertices]
    zmin, zmax = min(zs), max(zs)
    for i, v in enumerate(me.vertices):
        h = (v.co.z - zmin) / max(0.0001, zmax - zmin)
        band = 0.5 + 0.5 * math.sin(v.co.z * strata + noise.noise(v.co * 2.0) * 2.2)
        base = lerp3(ROCK_SHADOW, ROCK_LIT, min(1.0, h * 0.85 + band * 0.35))
        base = lerp3(ROCK_MID, base, 0.65)
        if h < 0.16:
            base = lerp3(base, ROCK_WET, 0.75)
        col.data[i].color = (*base, 1.0)
    for p in me.polygons:
        p.use_smooth = False
    me.materials.append(vcol_mat("RockVertex_" + name))
    ob.scale = (1.0, 0.86, 1.0)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return ob


rocks = []
for i, r in enumerate([1.9, 1.35, 1.0, 0.7, 0.45], start=1):
    rocks.append(make_rock(f"Rock_{i}", r, 100 + i, squash=0.8 - i * 0.03))
floor_to_zero(rocks)
for ob in bpy.context.scene.objects:
    ob.select_set(ob in rocks)
bpy.context.view_layer.objects.active = rocks[0]
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, "rocks.glb"), export_format="GLB",
                          use_selection=True, export_apply=True, export_yup=True,
                          export_cameras=False, export_lights=False)
print("WROTE rocks", os.path.getsize(os.path.join(OUT, "rocks.glb")))

# clear for plants
for ob in list(bpy.context.scene.objects):
    bpy.data.objects.remove(ob, do_unlink=True)

TRUNK = make_mat("PalmTrunk", "#7a6647", 0.8)
TRUNK_D = make_mat("PalmTrunkDark", "#584a33", 0.82)
LEAF_A = make_mat("LeafMid", "#65702d", 0.78)
LEAF_B = make_mat("LeafDark", "#3f4a22", 0.8)
LEAF_C = make_mat("LeafLight", "#7d8a38", 0.75)
PINK = make_mat("FlowerPink", "#cf6f9e", 0.62, emission=0.12)
PINK_D = make_mat("FlowerPinkDeep", "#a94f7b", 0.66)
STEM = make_mat("Stem", "#4d5a2a", 0.8)


def palm(name, height=6.0, lean=1.5, seed=1):
    rnd = random.Random(seed)
    objs = []
    pts = []
    for i in range(6):
        t = i / 5
        pts.append(Vector((lean * t * t, 0, height * t)))
    for i in range(5):
        objs.append(cyl_between(f"{name}_Trunk{i}", pts[i], pts[i + 1],
                               0.30 - 0.035 * i, 0.26 - 0.035 * i, TRUNK if i % 2 else TRUNK_D, 7))
    top = pts[-1]
    for j in range(9):
        ang = j * (math.tau / 9) + rnd.uniform(-0.2, 0.2)
        length = rnd.uniform(1.9, 2.8)
        droop = rnd.uniform(0.9, 1.6)
        verts, faces = [], []
        segs = 4
        for k in range(segs + 1):
            t = k / segs
            dist = length * t
            z = -droop * t * t
            w = 0.46 * math.sin(math.pi * min(1, t * 1.10)) * (1 - 0.30 * t) + 0.03
            cx = math.cos(ang) * dist
            cy = math.sin(ang) * dist
            # leaf plane roughly horizontal, slight V
            verts.append((cx - math.sin(ang) * w, cy + math.cos(ang) * w, z + 0.05))
            verts.append((cx + math.sin(ang) * w, cy - math.cos(ang) * w, z - 0.05))
        for k in range(segs):
            a = k * 2
            faces.append((a, a + 1, a + 3, a + 2))
        leaf = mesh_obj(f"{name}_Frond{j}", verts, faces, [LEAF_A, LEAF_B, LEAF_C][j % 3])
        leaf.location = top
        objs.append(leaf)
    # crown
    objs.append(sphere(f"{name}_Crown", 0.26, tuple(top), TRUNK_D, subdiv=1))
    return objs


def fern_bush(name, size=1.0, blades=16, seed=2):
    rnd = random.Random(seed)
    objs = []
    for i in range(blades):
        ang = i * (math.tau / blades) + rnd.uniform(-0.15, 0.15)
        length = size * rnd.uniform(0.7, 1.15)
        lift = rnd.uniform(0.55, 1.0)
        verts, faces = [], []
        segs = 3
        for k in range(segs + 1):
            t = k / segs
            dist = length * t
            z = lift * math.sin(t * 1.25) - 0.22 * t * t
            w = size * 0.17 * (1 - 0.45 * t) + 0.02
            cx, cy = math.cos(ang) * dist, math.sin(ang) * dist
            verts += [(cx - math.sin(ang) * w, cy + math.cos(ang) * w, z),
                      (cx + math.sin(ang) * w, cy - math.cos(ang) * w, z)]
        for k in range(segs):
            a = k * 2
            faces.append((a, a + 1, a + 3, a + 2))
        objs.append(mesh_obj(f"{name}_Blade{i}", verts, faces, [LEAF_A, LEAF_B, LEAF_C][i % 3]))
    return objs


def flower_bush(name, size=1.0, seed=3):
    rnd = random.Random(seed)
    objs = []
    objs += fern_bush(name + "_Leaves", size * 0.85, blades=12, seed=seed)
    for i in range(14):
        ang = rnd.uniform(0, math.tau)
        d = rnd.uniform(0.15, 0.62) * size
        z = rnd.uniform(0.30, 0.72) * size
        objs.append(sphere(f"{name}_Petal{i}", rnd.uniform(0.07, 0.115) * size,
                           (math.cos(ang) * d, math.sin(ang) * d, z),
                           PINK if i % 3 else PINK_D, subdiv=1))
    return objs


PALMS = []
PALMS += palm("Palm_A", 6.2, 1.7, 11)
PALMS += palm("Palm_B", 4.6, -1.2, 12)
FERNS = fern_bush("FernBush_A", 1.5, 18, 13)
FERNS += fern_bush("FernBush_B", 1.0, 14, 14)
FLOWERS = flower_bush("FlowerBush_A", 1.0, 15)

# group roots under empties so each asset is one node in three.js
def group(name, objs):
    root = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(root)
    for ob in objs:
        ob.parent = root
    return root


g1 = group("Palm", PALMS)
g2 = group("FernBush", FERNS)
g3 = group("FlowerBush", FLOWERS)
for root, objs in ((g1, PALMS), (g2, FERNS), (g3, FLOWERS)):
    floor_to_zero(objs)

for ob in bpy.context.scene.objects:
    ob.select_set(True)
bpy.context.view_layer.objects.active = g1
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, "plants.glb"), export_format="GLB",
                          use_selection=True, export_apply=True, export_yup=True,
                          export_cameras=False, export_lights=False)
print("WROTE plants", os.path.getsize(os.path.join(OUT, "plants.glb")))

# preview
cam_data = bpy.data.cameras.new("cam"); cam = bpy.data.objects.new("cam", cam_data)
bpy.context.collection.objects.link(cam)
cam.location = (11, -13, 8); cam.rotation_euler = (math.radians(68), 0, math.radians(40))
cam_data.lens = 50; bpy.context.scene.camera = cam
sun_data = bpy.data.lights.new("sun", "SUN"); sun_data.energy = 4.3
sun = bpy.data.objects.new("sun", sun_data); bpy.context.collection.objects.link(sun)
sun.rotation_euler = (math.radians(50), 0, math.radians(-30))
w = bpy.data.worlds.new("w"); bpy.context.scene.world = w; w.use_nodes = True
w.node_tree.nodes["Background"].inputs[0].default_value = (0.5, 0.68, 0.85, 1)
w.node_tree.nodes["Background"].inputs[1].default_value = 1.0
sc = bpy.context.scene
sc.render.engine = "BLENDER_EEVEE_NEXT"
sc.render.resolution_x = 900; sc.render.resolution_y = 620
sc.render.filepath = os.path.join(os.path.dirname(os.path.abspath(__file__)), "preview_plants.png")
bpy.ops.render.render(write_still=True)
print("RENDER", sc.render.filepath)
