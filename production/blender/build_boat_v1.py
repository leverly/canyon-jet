"""Author the hero jetboat for the canyon race, Blender 4.5 -> glTF.

Axes: +X = bow, +Y = port (left), +Z = up, waterline z=0, length ~4.6 m.
Run: blender -b -P build_boat.py
"""
import bpy, bmesh, math, os
from mathutils import Vector, Euler

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "app", "assets")
os.makedirs(OUT, exist_ok=True)


def srgb(hexstr):
    h = hexstr.lstrip("#")
    c = [int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)]
    return tuple((v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4) for v in c)


def make_mat(name, hexcol, rough=0.5, metal=0.0, alpha=1.0, emission=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes["Principled BSDF"]
    c = srgb(hexcol)
    bsdf.inputs["Base Color"].default_value = (*c, 1.0)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
        m.blend_method = "BLEND"
    if emission > 0:
        bsdf.inputs["Emission Color"].default_value = (*c, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission
    return m


def mesh_obj(name, verts, faces, mat):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.validate()
    me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    ob.data.materials.append(mat)
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    return ob


def cube(name, size, loc, mat, rot=(0, 0, 0), bevel=0.015):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    ob = bpy.context.object
    ob.name = name
    ob.scale = (size[0] / 2, size[1] / 2, size[2] / 2)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel > 0:
        b = ob.modifiers.new("bev", "BEVEL")
        b.width = bevel
        b.segments = 2
    ob.data.materials.append(mat)
    return ob


def cyl(name, r, depth, loc, mat, rot=(0, 0, 0), verts=14):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=depth, location=loc, rotation=rot)
    ob = bpy.context.object
    ob.name = name
    ob.data.materials.append(mat)
    return ob


def sphere(name, r, loc, mat, scale=(1, 1, 1), subdiv=2):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=subdiv, radius=r, location=loc)
    ob = bpy.context.object
    ob.name = name
    ob.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    ob.data.materials.append(mat)
    return ob


def cyl_between(name, p1, p2, r, mat, verts=8):
    a, b = Vector(p1), Vector(p2)
    d = b - a
    mid = (a + b) / 2
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=d.length, location=mid)
    ob = bpy.context.object
    ob.name = name
    ob.rotation_euler = d.to_track_quat("Z", "Y").to_euler()
    ob.data.materials.append(mat)
    return ob


# ---------------------------------------------------------------- scene reset
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

ORANGE = make_mat("BoatOrange", "#cf5527", 0.42)
ORANGE_HI = make_mat("BoatOrangeHi", "#f0783a", 0.38)
NAVY = make_mat("BoatNavy", "#1d3557", 0.5)
WHITE = make_mat("BoatWhite", "#f3efe4", 0.4)
DARK = make_mat("BoatDark", "#20262e", 0.55)
GLASS = make_mat("BoatGlass", "#9fd3e6", 0.12, alpha=0.38)
SKIN = make_mat("CrewSkin", "#d99a6c", 0.62)
HAIR_BROWN = make_mat("HairBrown", "#3b2419", 0.7)
HAIR_BLONDE = make_mat("HairBlonde", "#e0b45f", 0.65)
VEST = make_mat("VestYellow", "#edb760", 0.58)
WETSUIT = make_mat("WetsuitNavy", "#1a2b45", 0.62)
DOODLE = make_mat("DoodleWhite", "#eae4d8", 0.5)

# ---------------------------------------------------------------- hull loft
# x, deck half-beam, chine half-beam, deck z, chine z, keel z
SECTIONS = [
    (2.30, 0.05, 0.02, 0.66, 0.48, 0.30),
    (2.05, 0.28, 0.18, 0.68, 0.44, 0.16),
    (1.70, 0.55, 0.40, 0.70, 0.38, 0.02),
    (1.25, 0.76, 0.62, 0.71, 0.32, -0.08),
    (0.60, 0.90, 0.78, 0.72, 0.26, -0.17),
    (-0.20, 0.95, 0.83, 0.72, 0.24, -0.21),
    (-1.00, 0.94, 0.81, 0.71, 0.24, -0.20),
    (-1.70, 0.89, 0.74, 0.70, 0.26, -0.16),
    (-2.18, 0.80, 0.64, 0.68, 0.30, -0.08),
]

verts, faces = [], []
ring = []
for (x, wd, wc, zd, zc, zk) in SECTIONS:
    i = len(verts)
    verts += [
        (x, wd, zd), (x, wc, zc), (x, 0.0, zk),      # port
        (x, -wc, zc), (x, -wd, zd),                   # starboard
    ]
    ring.append(i)

for s in range(len(SECTIONS) - 1):
    a, b = ring[s], ring[s + 1]
    # topsides
    faces.append((a + 0, a + 1, b + 1, b + 0))
    faces.append((a + 1, a + 2, b + 2, b + 1))
    faces.append((a + 2, a + 3, b + 3, b + 2))
    faces.append((a + 3, a + 4, b + 4, b + 3))
    # deck top
    faces.append((a + 0, b + 0, b + 4, a + 4))
# transom cap
a = ring[-1]
faces.append((a + 0, a + 1, a + 2, a + 3, a + 4))
# bow cap
a = ring[0]
faces.append((a + 4, a + 3, a + 2, a + 1, a + 0))
hull = mesh_obj("Boat_Hull", verts, faces, ORANGE)

# ---------------------------------------------------------------- gunwale + rub rail
def strip(name, mat, off_out, z_off, inset, width, z_top):
    vs, fs = [], []
    for (x, wd, wc, zd, zc, zk) in SECTIONS:
        y_out = wd + off_out
        vs += [(x, y_out, zd + z_off), (x, max(0.02, wd - inset), zd + z_top)]
    for s in range(len(SECTIONS) - 1):
        a, b = s * 2, (s + 1) * 2
        for side in (1, -1):
            if side == 1:
                fs.append((a, a + 1, b + 1, b))
            else:
                fs.append((a + 1, a, b, b + 1))
    ob = mesh_obj(name, vs, fs, mat)
    # mirror for starboard by scaling y
    ob2 = ob.copy()
    ob2.data = ob.data.copy()
    ob2.name = name + "_S"
    bpy.context.collection.objects.link(ob2)
    ob2.scale = (1, -1, 1)
    bpy.context.view_layer.objects.active = ob2
    ob2.select_set(True)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    ob2.select_set(False)
    return ob, ob2


strip("Boat_Gunwale", WHITE, 0.015, 0.02, 0.10, 0.02, 0.055)
strip("Boat_RubRail", NAVY, 0.035, -0.055, 0.035, 0.055, -0.02)

# white sheer stripe laid on the topside surface (t = fraction deck->chine)
def hull_stripe(name, t0, t1, mat, proud=1.008):
    vs, fs = [], []
    for (x, wd, wc, zd, zc, zk) in SECTIONS:
        for t in (t0, t1):
            y = (wd + (wc - wd) * t) * proud
            z = zd + (zc - zd) * t
            vs += [(x, y, z)]
    for s_i in range(len(SECTIONS) - 1):
        a, b = s_i * 2, (s_i + 1) * 2
        for side in (1, -1):
            if side == 1:
                fs.append((a, a + 1, b + 1, b))
            else:
                fs.append((a + 1, a, b, b + 1))
    ob = mesh_obj(name + "_P", vs, fs, mat)
    ob2 = ob.copy(); ob2.data = ob.data.copy(); ob2.name = name + "_S"
    bpy.context.collection.objects.link(ob2)
    ob2.scale = (1, -1, 1)
    bpy.context.view_layer.objects.active = ob2
    ob2.select_set(True)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    ob2.select_set(False)


hull_stripe("Boat_SheerStripe", 0.30, 0.40, WHITE)

# ---------------------------------------------------------------- cockpit tub
CKY = 0.62
CK_X0, CK_X1 = -1.62, 0.62
tub_floor = cube("Boat_CockpitFloor", (CK_X1 - CK_X0, CKY * 2, 0.05), ((CK_X0 + CK_X1) / 2, 0, 0.745), DARK, bevel=0)
for nm, size, loc in [
    ("Cockpit_RimF", (CK_X1 - CK_X0 + 0.1, 0.07, 0.12), ((CK_X0 + CK_X1) / 2, CKY, 0.80)),
    ("Cockpit_RimB", (CK_X1 - CK_X0 + 0.1, 0.07, 0.12), ((CK_X0 + CK_X1) / 2, -CKY, 0.80)),
    ("Cockpit_RimL", (0.07, CKY * 2, 0.12), (CK_X0, 0, 0.80)),
    ("Cockpit_RimR", (0.07, CKY * 2, 0.12), (CK_X1, 0, 0.80)),
]:
    cube(nm, size, loc, NAVY, bevel=0.012)

# ---------------------------------------------------------------- console + screen
cube("Boat_Console", (0.52, 0.66, 0.34), (0.32, 0, 0.92), NAVY, bevel=0.03)
cube("Boat_ConsoleTop", (0.56, 0.70, 0.05), (0.32, 0, 1.10), WHITE, bevel=0.02)
# raked windscreen
bpy.ops.mesh.primitive_cube_add(size=1, location=(0.60, 0, 1.26), rotation=(0, math.radians(-24), 0))
ws = bpy.context.object
ws.name = "Boat_Windscreen"
ws.scale = (0.015, 0.34, 0.22)
bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
ws.data.materials.append(GLASS)
cube("Boat_ScreenFrame", (0.05, 0.70, 0.05), (0.63, 0, 1.365), WHITE, rot=(0, math.radians(-24), 0), bevel=0.01)

# wheel: torus with normal +X
bpy.ops.mesh.primitive_torus_add(major_radius=0.15, minor_radius=0.022, location=(0.26, 0.26, 1.16), rotation=(0, math.radians(90), 0), major_segments=16, minor_segments=6)
wheel = bpy.context.object
wheel.name = "Boat_Wheel"
wheel.data.materials.append(DARK)
cyl("Boat_WheelHub", 0.045, 0.12, (0.26, 0.26, 1.16), DARK, rot=(0, math.radians(90), 0))
# grab rail for passenger
cyl_between("Boat_GrabRail", (0.05, -0.30, 1.13), (0.05, -0.55, 1.02), 0.022, WHITE)
cyl_between("Boat_GrabRail2", (0.05, -0.55, 1.02), (0.30, -0.58, 1.02), 0.022, WHITE)

# ---------------------------------------------------------------- seats
def seat(x, y, tag):
    cube(f"Seat_{tag}_Base", (0.50, 0.46, 0.14), (x, y, 0.83), NAVY, bevel=0.03)
    b = cube(f"Seat_{tag}_Back", (0.13, 0.46, 0.52), (x - 0.26, y, 1.07), NAVY, rot=(0, math.radians(-12), 0), bevel=0.03)
    cube(f"Seat_{tag}_Piping", (0.02, 0.48, 0.06), (x - 0.33, y, 1.30), ORANGE_HI, rot=(0, math.radians(-12), 0), bevel=0.008)
    return b


seat(-0.52, 0.27, "Driver")
seat(-0.52, -0.27, "Passenger")

# ---------------------------------------------------------------- crew
def rider(tag, y, hair_mat, lean=0.0):
    x = -0.50
    # hips + torso, leaning slightly forward
    cube(f"Rider_{tag}_Torso", (0.30, 0.38, 0.46), (x + 0.02 + lean, y, 1.06), WETSUIT, rot=(0, math.radians(-8), 0), bevel=0.06)
    cube(f"Rider_{tag}_Vest", (0.34, 0.42, 0.32), (x + 0.03 + lean, y, 1.13), VEST, rot=(0, math.radians(-8), 0), bevel=0.05)
    cube(f"Rider_{tag}_VestStrap", (0.36, 0.05, 0.34), (x + 0.03 + lean, y, 1.13), DARK, rot=(0, math.radians(-8), 0), bevel=0.008)
    cyl(f"Rider_{tag}_Neck", 0.055, 0.10, (x + 0.05 + lean, y, 1.31), SKIN, verts=8)
    sphere(f"Rider_{tag}_Head", 0.112, (x + 0.07 + lean, y, 1.41), SKIN, scale=(0.95, 0.9, 1.02))
    sphere(f"Rider_{tag}_Hair", 0.118, (x + 0.02 + lean, y, 1.45), hair_mat, scale=(1.0, 0.98, 0.72), subdiv=2)
    # legs, hidden mostly by the seat but keeps the silhouette right
    cyl_between(f"Rider_{tag}_ThighL", (x + 0.02, y + 0.13, 0.92), (x + 0.34, y + 0.15, 0.90), 0.075, WETSUIT)
    cyl_between(f"Rider_{tag}_ThighR", (x + 0.02, y - 0.13, 0.92), (x + 0.34, y - 0.15, 0.90), 0.075, WETSUIT)
    return (x + 0.07 + lean, y)


driver_head = rider("Driver", 0.27, HAIR_BROWN, 0.02)
rider("Passenger", -0.27, HAIR_BLONDE, -0.01)

# arms: driver to wheel, passenger to console rail
for side, sy in (("L", 0.18), ("R", -0.18)):
    cyl_between(f"Rider_Driver_UpperArm{side}", (-0.40, 0.27 + sy, 1.20), (-0.16, 0.27 + sy * 0.9, 1.06), 0.055, WETSUIT)
    cyl_between(f"Rider_Driver_Forearm{side}", (-0.16, 0.27 + sy * 0.9, 1.06), (0.16, 0.26 + sy * 0.5, 1.14), 0.048, SKIN)
    cyl_between(f"Rider_Pass_UpperArm{side}", (-0.42, -0.27 + sy, 1.20), (-0.20, -0.27 + sy * 0.9, 1.05), 0.055, WETSUIT)
    cyl_between(f"Rider_Pass_Forearm{side}", (-0.20, -0.27 + sy * 0.9, 1.05), (0.12, -0.33, 1.09), 0.048, SKIN)

# ---------------------------------------------------------------- jet drive + details
cyl("Jet_Nozzle", 0.16, 0.26, (-2.24, 0, 0.30), DARK, rot=(0, math.radians(90), 0), verts=14)
bpy.ops.mesh.primitive_torus_add(major_radius=0.165, minor_radius=0.028, location=(-2.36, 0, 0.30), rotation=(0, math.radians(90), 0), major_segments=14, minor_segments=6)
ring = bpy.context.object
ring.name = "Jet_Ring"
ring.data.materials.append(ORANGE_HI)
cube("Jet_Deflector", (0.18, 0.30, 0.05), (-2.33, 0, 0.20), DARK, rot=(0, math.radians(18), 0), bevel=0.01)

# bow JET plate + side strakes
cube("Boat_JetPlate", (0.26, 0.02, 0.11), (1.42, 0.63, 0.585), WHITE, rot=(math.radians(-16), 0, 0), bevel=0.006)
cube("Boat_JetPlate_S", (0.26, 0.02, 0.11), (1.42, -0.63, 0.585), WHITE, rot=(math.radians(16), 0, 0), bevel=0.006)
for i, (x, y) in enumerate([(0.25, 0.90), (-0.55, 0.93), (0.25, -0.90), (-0.55, -0.93)]):
    cube(f"Boat_Sponson{i}", (0.9, 0.10, 0.10), (x, y, 0.30), ORANGE_HI, bevel=0.02)
# bow cleat + rear tow eye
cyl_between("Boat_BowCleat", (2.02, -0.10, 0.72), (2.02, 0.10, 0.72), 0.025, DARK)
cyl_between("Boat_TowEye", (-2.16, -0.08, 0.62), (-2.16, 0.08, 0.62), 0.02, DARK)

# ---------------------------------------------------------------- export
for ob in bpy.context.scene.objects:
    ob.select_set(True)
bpy.context.view_layer.objects.active = hull
glb = os.path.join(OUT, "boat.glb")
bpy.ops.export_scene.gltf(
    filepath=glb,
    export_format="GLB",
    use_selection=True,
    export_apply=True,
    export_yup=True,
    export_cameras=False,
    export_lights=False,
)
print("WROTE", glb, os.path.getsize(glb), "bytes")
print("objects", len(bpy.context.scene.objects))

# ---------------------------------------------------------------- preview render
cam_data = bpy.data.cameras.new("cam")
cam = bpy.data.objects.new("cam", cam_data)
bpy.context.collection.objects.link(cam)
cam.location = (-7.2, 5.6, 3.4)
cam.rotation_euler = Euler((math.radians(72), 0, math.radians(-128)))
cam_data.lens = 55
scene.camera = cam

sun_data = bpy.data.lights.new("sun", "SUN")
sun_data.energy = 4.0
sun_data.angle = math.radians(8)
sun = bpy.data.objects.new("sun", sun_data)
bpy.context.collection.objects.link(sun)
sun.rotation_euler = Euler((math.radians(52), 0, math.radians(-35)))

world = bpy.data.worlds.new("w")
scene.world = world
world.use_nodes = True
world.node_tree.nodes["Background"].inputs[0].default_value = (0.35, 0.55, 0.8, 1)
world.node_tree.nodes["Background"].inputs[1].default_value = 0.9

scene.render.engine = "BLENDER_EEVEE_NEXT"
scene.render.resolution_x = 960
scene.render.resolution_y = 600
scene.render.film_transparent = False
scene.render.filepath = os.path.join(os.path.dirname(os.path.abspath(__file__)), "preview_boat.png")
bpy.ops.render.render(write_still=True)
print("RENDER", scene.render.filepath)
