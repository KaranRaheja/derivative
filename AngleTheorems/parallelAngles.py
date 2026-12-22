from manim import *

class AngleRules(Scene):
    def construct(self):
        
        GREY = "#4B4E53"
        angleRadius = 0.25
        
        A = np.array([-2, 1, 0])
        B = np.array([2, 1, 0])
        C = np.array([-2, -1, 0])
        D = np.array([2, -1, 0])        
                
        E = np.array([1, 2, 0])        
        F = np.array([-1, -2, 0])        
        
        
        
        topLine = Line(A, B, color = GREY)
        bottomLine = Line(C, D, color = GREY)
        cutLine = Line(E, F, color = GREY)
        
        
        G = np.array([0.5, 1, 0])
        H = np.array([-0.5,-1,0])
        
        AGE_angleLabel = AnnularSector(
                inner_radius=0, outer_radius=angleRadius +0.25,
                angle = Line(A, G).get_angle() - Line(E, G).get_angle(),
                start_angle= Line(G, E).get_angle(),
                fill_opacity = 0.75,
                fill_color = RED,
                arc_center = G,
                stroke_width=0.1
            )


        
        BGE_angleLabel = AnnularSector(
                inner_radius=0, outer_radius=angleRadius +0.25,
                angle = Line(E, G).get_angle() + Line(B, G).get_angle(),
                start_angle= Line(G, B).get_angle(),
                fill_opacity = 0.75,
                fill_color = GREEN,
                arc_center = G,
                stroke_width=0.1
            )
        
    
        AGF_angleLabel = AnnularSector(
                inner_radius=0, outer_radius=angleRadius +0.25,
                angle = Line(G, A).get_angle() + Line(G, F).get_angle(),
                start_angle= Line(G, A).get_angle(),
                fill_opacity = 0.75,
                fill_color = GREEN,
                arc_center = G,
                stroke_width=0.1
            )

        
        BGF_angleLabel =AnnularSector(
                inner_radius=0, outer_radius=angleRadius +0.25,
                angle = Line(G, B).get_angle() + Line(G, F).get_angle(),
                start_angle= Line(G, B).get_angle(),
                fill_opacity = 0.75,
                fill_color = RED,
                arc_center = G,
                stroke_width=0.1
            )

        
        
        
        
        CHE_angleLabel = AnnularSector(
                inner_radius=0, outer_radius=angleRadius +0.25,
                angle = Line(C, H).get_angle() - Line(E, H).get_angle(),
                start_angle= Line(H, E).get_angle(),
                fill_opacity = 0.75,
                fill_color = RED,
                arc_center = H,
                stroke_width=0.1
            )

        
        DHE_angleLabel = AnnularSector(
                inner_radius=0, outer_radius=angleRadius +0.25,
                angle = Line(E, H).get_angle() + Line(D, H).get_angle(),
                start_angle= Line(H, D).get_angle(),
                fill_opacity = 0.75,
                fill_color = GREEN,
                arc_center = H,
                stroke_width=0.1
            )

        
    
        CHF_angleLabel = AnnularSector(
                inner_radius=0, outer_radius=angleRadius +0.25,
                angle = Line(H, C).get_angle() + Line(H, F).get_angle(),
                start_angle= Line(H, C).get_angle(),
                fill_opacity = 0.75,
                fill_color = GREEN,
                arc_center = H,
                stroke_width=0.1
            )

        DHF_angleLabel = AnnularSector(
                inner_radius=0, outer_radius=angleRadius +0.25,
                angle = Line(H, D).get_angle() + Line(H, F).get_angle(),
                start_angle= Line(H, D).get_angle(),
                fill_opacity = 0.75,
                fill_color = RED,
                arc_center = H,
                stroke_width=0.1
            )
        
        def get_chevron(line, position=0.9, size=0.2, angle=PI/6):
            point = line.point_from_proportion(position)

            direction = line.get_unit_vector()

            # Rotate direction slightly to form ">"
            rot1 = rotation_matrix(angle, OUT)
            rot2 = rotation_matrix(-angle, OUT)

            vec1 = np.dot(rot1, direction)
            vec2 = np.dot(rot2, direction)

            seg1 = Line(point, point + vec1 * size, stroke_width=3, color = GREY)
            seg2 = Line(point, point + vec2 * size, stroke_width=3, color = GREY)

            return VGroup(seg1, seg2).rotate(np.pi)
        
        topTick = get_chevron(topLine)
        bottomTick = get_chevron(bottomLine)
        
        # self.add(topLine,bottomLine, cutLine, AGE_angleLabel, BGE_angleLabel, AGF_angleLabel, BGF_angleLabel,
        #          CHE_angleLabel, DHE_angleLabel, CHF_angleLabel, DHF_angleLabel, topTick, bottomTick)
        
        
        self.play(Create(topLine), Create(bottomLine), Create(topTick), Create(bottomTick))
        self.wait(1)
        self.play(Create(cutLine))
        self.wait(1)
        
        self.play(GrowFromPoint(AGE_angleLabel, G), GrowFromPoint(BGF_angleLabel, G))
        self.wait(1)
        self.play(GrowFromPoint(BGE_angleLabel, G), GrowFromPoint(AGF_angleLabel, G))
        self.wait(1)
        
        # self.play(AGE_angleLabel.animate.scale(0, about_point = G),BGF_angleLabel.animate.scale(0, about_point = G))
        # self.wait(1)
        # self.play(BGE_angleLabel.animate.scale(0, about_point = G),AGF_angleLabel.animate.scale(0, about_point = G))
        # self.wait(1)
        
        self.play(Indicate(VGroup(topLine, topTick, bottomLine, bottomTick)))
        self.wait(1)
        self.play(Indicate(cutLine))
        self.wait(1)
        
        topCircle = Circle(0.75, color = YELLOW).move_arc_center_to(G)
        bottomCircle = Circle(0.75, color = YELLOW).move_arc_center_to(H)
        
        self.play(Create(topCircle), VGroup(AGE_angleLabel, BGE_angleLabel, AGF_angleLabel, BGF_angleLabel).animate.set_fill(opacity = 0.25))
        self.wait(1)
        self.play(Create(bottomCircle))
        self.wait(1)
        self.play(topCircle.animate.set_opacity(0),bottomCircle.animate.set_opacity(0), VGroup(AGE_angleLabel, BGE_angleLabel, AGF_angleLabel, BGF_angleLabel).animate.set_fill(opacity = 0.75),GrowFromPoint(CHE_angleLabel, H), GrowFromPoint(DHF_angleLabel, H),GrowFromPoint(CHF_angleLabel, H), GrowFromPoint(DHE_angleLabel, H))
        self.wait(1)


        self.play(VGroup(AGE_angleLabel, BGE_angleLabel, CHF_angleLabel, DHF_angleLabel).animate.set_fill(opacity = 0.25))
        self.wait(1)
        
        AG_line = Line(A, G, color = YELLOW)
        GH_line = Line(G, H, color = YELLOW)
        HD_line = Line(H, D, color = YELLOW)
        GB_line = Line(G, B, color = YELLOW)
        HC_line = Line(H, C, color = YELLOW)
        HF_line = Line(H, F, color = YELLOW)
        GE_line = Line(G, E, color = YELLOW)
        
        self.play(Create(AG_line),
                  Create(GH_line),
                  Create(HD_line), VGroup(BGF_angleLabel, CHE_angleLabel).animate.set_fill(opacity = 0.25))
        self.wait(1)
        
        self.play(Uncreate(HD_line), Uncreate(AG_line), Create(GB_line), Create(HC_line),
                  VGroup(BGF_angleLabel, CHE_angleLabel).animate.set_fill(opacity = 0.75),
                  VGroup(AGF_angleLabel, DHE_angleLabel).animate.set_fill(opacity = 0.25))
        self.wait(1)
        
        self.play(VGroup(AGF_angleLabel, DHE_angleLabel, AGE_angleLabel, BGE_angleLabel, CHF_angleLabel, DHF_angleLabel).animate.set_fill(opacity = 0.75),
                  Uncreate(GB_line), Uncreate(HC_line), Uncreate(GH_line))
        self.wait(1)
        
        GH_line = Line(G, H, color = YELLOW)
        HF_line = Line(H, F, color = YELLOW)
        GB_line = Line(G, B, color = YELLOW)
        HD_line = Line(H, D, color = YELLOW)
        
        self.play(Create(VGroup(GB_line, GH_line, HF_line, HD_line)),
                  VGroup(AGE_angleLabel, BGE_angleLabel, AGF_angleLabel, CHE_angleLabel, CHF_angleLabel, DHE_angleLabel).animate.set_fill(opacity = 0.25))
        self.wait(1)
        
        AG_line = Line(A, G, color = YELLOW)
        HC_line = Line(H, C, color = YELLOW)
               
        self.play(Uncreate(VGroup(HD_line, GB_line)), Create(VGroup(AG_line, HC_line)),
                  VGroup(DHF_angleLabel, BGF_angleLabel).animate.set_fill(opacity=0.25),
                  VGroup(CHF_angleLabel, AGF_angleLabel).animate.set_fill(opacity=0.75))
        self.wait(1)
        
        self.play(Uncreate(HF_line), Create(GE_line),
                  VGroup(CHF_angleLabel, AGF_angleLabel).animate.set_fill(opacity=0.25),
                  VGroup(AGE_angleLabel, CHE_angleLabel).animate.set_fill(opacity=0.75))
        self.wait(1)
        
        GB_line = Line(G, B, color = YELLOW)
        HD_line = Line(H, D, color = YELLOW)
        self.play(Uncreate(VGroup(AG_line, HC_line)), Create(VGroup(HD_line, GB_line)),
                  VGroup(AGE_angleLabel, CHE_angleLabel).animate.set_fill(opacity=0.25),
                  VGroup(BGE_angleLabel, DHE_angleLabel).animate.set_fill(opacity=0.75))
        self.wait(1)
        
        AG_line = Line(A, G, color = YELLOW)
        
        self.play(Uncreate(VGroup(HD_line, GE_line, GH_line)),
                  Create(AG_line),
                  AGE_angleLabel.animate.set_fill(opacity = 0.75),
                  DHE_angleLabel.animate.set_fill(opacity=0.25))
        self.wait(1)
        self.play(Indicate(AGE_angleLabel), Indicate(BGE_angleLabel))
        self.wait(1)


        HD_line = Line(H, D, color = YELLOW)
        GH_line = Line(G, H, color = YELLOW)
        self.play(VGroup(AGE_angleLabel, BGE_angleLabel).animate.set_fill(opacity = 0.25),
                  VGroup(BGF_angleLabel, DHE_angleLabel).animate.set_fill(opacity=0.75),
                  Create(VGroup(GH_line, HD_line)),
                  Uncreate(AG_line))
        self.wait(1)
        
        
        AG_line = Line(A, G, color = YELLOW)
        HC_line = Line(H, C, color = YELLOW)
        
        self.play(Uncreate(VGroup(GB_line, HD_line)),
                  Create(VGroup(HC_line, AG_line)),
                  VGroup(BGF_angleLabel, DHE_angleLabel).animate.set_fill(opacity = 0.25),
                  VGroup(CHE_angleLabel, AGF_angleLabel).animate.set_fill(opacity=0.75))
        self.wait(1)
        
        self.play(Uncreate(VGroup(HC_line, AG_line, topLine, topTick, bottomLine, bottomTick, cutLine, GH_line)),
                  VGroup(AGE_angleLabel, BGE_angleLabel, BGF_angleLabel, AGF_angleLabel).animate.scale(0, about_point = G),
                  VGroup(CHE_angleLabel, DHE_angleLabel, DHF_angleLabel, CHF_angleLabel).animate.scale(0, about_point = H))
        self.wait(1)