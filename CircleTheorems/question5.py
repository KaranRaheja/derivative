from manim import *

class CreateCircle(Scene):
    def construct(self):
        
        # VARIABLES
        dotRadius = 0
        circleRadius = 3
        
        GREY = "#4B4E53"
        
        circle = Circle(radius = circleRadius, stroke_width = 8, stroke_color = GREY)
        
        A_angle = 225
        A = circle.point_at_angle(np.deg2rad(A_angle))
        B = circle.point_at_angle(np.deg2rad(-15))
        C = circle.point_at_angle(np.deg2rad(A_angle-180))
        D = circle.point_at_angle(np.deg2rad(110))
        O = circle.get_center()
        
        AB_line = Line(A, B, color = GREY)
        AD_line = Line(A, D, color = GREY)
        BC_line = Line(B, C, color = GREY)
        BD_line = Line(B, D, color = GREY)
        CA_line = Line(C, A, color = GREY)
        
        def line_intersection(line1, line2):
            """Return intersection point (x, y, 0) of two Manim Line objects"""
            p1, p2 = line1.get_start()[:2], line1.get_end()[:2]
            p3, p4 = line2.get_start()[:2], line2.get_end()[:2]

            # Line 1 represented as a1x + b1y = c1
            a1 = p2[1] - p1[1]
            b1 = p1[0] - p2[0]
            c1 = a1*p1[0] + b1*p1[1]

            # Line 2 represented as a2x + b2y = c2
            a2 = p4[1] - p3[1]
            b2 = p3[0] - p4[0]
            c2 = a2*p3[0] + b2*p3[1]

            determinant = a1*b2 - a2*b1

            if np.isclose(determinant, 0):
                # Lines are parallel (or coincident)
                return None

            x = (b2*c1 - b1*c2) / determinant
            y = (a1*c2 - a2*c1) / determinant
            return np.array([x, y, 0.0])
        
        E = line_intersection(CA_line, BD_line)
        
        BE_line = Line(B, E, color = GREY)
        CE_line = Line(C, E, color = GREY)
        DE_line = Line(D, E, color = GREY)
        AE_line = Line(A, E, color = GREY)
        shapeLines = VGroup(AB_line, AD_line, BC_line, BD_line, CA_line)
        
        bottomHalf = Arc(circleRadius, np.deg2rad(A_angle), PI)
        
        
        O_dot = Dot(O, 0.05, color = GREY)
        
        A_label = Tex("A", color = GREY).next_to(A, LEFT)
        B_label = Tex("B", color = GREY).next_to(B, RIGHT)
        C_label = Tex("C", color = GREY).next_to(C, RIGHT)
        D_label = Tex("D", color = GREY).next_to(D, UP)
        O_label = Tex("O", color = GREY).next_to(O, DOWN)
        E_label = Tex("E", color = GREY).next_to(E, DOWN)
        shapeLabels = VGroup(A_label, B_label, C_label, D_label)
               
        self.add(circle)
        
        # ABCD on circumference      
        self.play(Create(shapeLines), Write(shapeLabels))
        self.wait(1)
        
        # Centre O
        self.play(Create(O_dot), Write(O_label))
        self.wait(1)
        
        # Point E
        self.play(Indicate(CA_line))
        self.add(CE_line,AE_line)
        self.remove(CA_line)
        self.wait(1)
        self.play(Indicate(BD_line))
        self.remove(BD_line)
        self.add(BE_line, DE_line)
        
        self.wait(1)
        self.play(Write(E_label))
        self.wait(1)
        
        # CAB = 25
        CAB_angleLabel = AnnularSector(
                inner_radius=0, outer_radius=0.75,
                angle = Line(A,C).get_angle()-Line(A, B).get_angle(),
                start_angle= Line(A, B).get_angle(),
                fill_opacity = 0.75,
                fill_color = BLUE,
                arc_center = A,
                stroke_width=0.1
            )
        
        CAB_25 = Tex("25°", color = BLUE).move_to(CAB_angleLabel.point_from_proportion(0.5)).shift(-0.15 * (CAB_angleLabel.point_from_proportion(0.5) - BC_line.get_center()))
        
        self.play(GrowFromPoint(CAB_angleLabel, A), Write(CAB_25))    
        self.wait(1)

        # DEC = 100
        DEC_angleLabel = AnnularSector(
                inner_radius=0, outer_radius=0.75,
                angle = Line(E,C).get_angle()-Line(E, D).get_angle(),
                start_angle= Line(E, D).get_angle(),
                fill_opacity = 0.75,
                fill_color = BLUE,
                arc_center = E,
                stroke_width=0.1
            )
        
        DEC_100 = Tex("100°", color = BLUE).next_to(DEC_angleLabel, UP)#.move_to(DEC_angleLabel.point_from_proportion(0.3)).shift(-0.3 * (DEC_angleLabel.point_from_proportion(0.5) - Line(D, C).get_center()))
        
        self.play(GrowFromPoint(DEC_angleLabel, E), Write(DEC_100))    
        self.wait(1)
        
        # DAC = ?
        DAC_angleLabel = AnnularSector(
                inner_radius=0, outer_radius=0.75,
                angle = Line(A,D).get_angle()-Line(A, C).get_angle(),
                start_angle= Line(A, C).get_angle(),
                fill_opacity = 0.75,
                fill_color = BLUE,
                arc_center = A,
                stroke_width=0.1
            )
        
        DAC_x = MathTex("x", color = BLUE).move_to(DAC_angleLabel.point_from_proportion(0.5)).shift(-0.1 * (DAC_angleLabel.point_from_proportion(0.5) - Line(D, E).get_center()))
        
        self.play(GrowFromPoint(DAC_angleLabel, A), Write(DAC_x))    
        self.wait(1)
        
        # AEB = 100
        AEB_angleLabel = AnnularSector(
                inner_radius=0, outer_radius=0.75,
                angle = -Line(E,A).get_angle()+Line(E, B).get_angle(),
                start_angle= Line(E, A).get_angle(),
                fill_opacity = 0.75,
                fill_color = RED,
                arc_center = E,
                stroke_width=0.1
            )
        
        AEB_100 = Tex("100°", color = RED).next_to(AEB_angleLabel, DOWN)#.move_to(DEC_angleLabel.point_from_proportion(0.3)).shift(-0.3 * (DEC_angleLabel.point_from_proportion(0.5) - Line(D, C).get_center()))
        
        def angleVal(A, B):
            return np.rad2deg(Line(A, B).get_angle())

        self.play(GrowFromPoint(AEB_angleLabel, E), Write(AEB_100))    
        self.wait(1)
        self.play(Indicate(DEC_angleLabel), Indicate(AEB_angleLabel))        
        self.wait(1)
        
        # Isolate AEB
        isolateOpacity = 0.15
        self.play(circle.animate.set_stroke(opacity=isolateOpacity),
                  AD_line.animate.set_stroke(opacity=isolateOpacity),
                  DE_line.animate.set_stroke(opacity=isolateOpacity),
                  CE_line.animate.set_stroke(opacity=isolateOpacity),
                  BC_line.animate.set_stroke(opacity=isolateOpacity),
                  DEC_angleLabel.animate.set_fill(opacity=isolateOpacity),
                  DEC_100.animate.set_fill(opacity=isolateOpacity),
                  DAC_angleLabel.animate.set_fill(opacity=isolateOpacity),
                  DAC_x.animate.set_fill(opacity=isolateOpacity),
                  D_label.animate.set_fill(opacity=isolateOpacity),
                  C_label.animate.set_fill(opacity=isolateOpacity),
                  O_label.animate.set_fill(opacity=isolateOpacity),
                  O_dot.animate.set_fill(opacity=isolateOpacity))   
        self.wait(1)
        
        # ABE = 55
        ABE_angleLabel = AnnularSector(
                inner_radius=0, outer_radius=0.75,
                angle = 2*PI - (Line(B,D).get_angle()-Line(B, A).get_angle()),
                start_angle= Line(B, D).get_angle(),
                fill_opacity = 0.75,
                fill_color =RED,
                arc_center = B,
                stroke_width=0.1
            )
        
        ABE_55 = Tex("55°", color = RED).move_to(ABE_angleLabel.point_from_proportion(0.5)).shift(-0.15 * (ABE_angleLabel.point_from_proportion(0.5) - O_dot.get_center()))
        
        self.play(GrowFromPoint(ABE_angleLabel, B), Write(ABE_55))    
        self.wait(1)
        
        # Isolate ABC
        self.play(CE_line.animate.set_stroke(opacity=1),
                  BE_line.animate.set_stroke(opacity=isolateOpacity),
                  BC_line.animate.set_stroke(opacity=1),
                  AEB_angleLabel.animate.set_fill(opacity=isolateOpacity),
                  AEB_100.animate.set_fill(opacity=isolateOpacity),
                  ABE_angleLabel.animate.set_fill(opacity=isolateOpacity),
                  ABE_55.animate.set_fill(opacity=isolateOpacity),
                  C_label.animate.set_fill(opacity=1),
                  E_label.animate.set_fill(opacity=isolateOpacity))
        self.wait(1)
        
        # ABC = 90
        ABC_angleLabel =RightAngle(Line(B, A), Line(B, C), color = GREY)
        self.play(Create(ABC_angleLabel))
        self.wait(1)
        semicircle = VGroup(AE_line, CE_line, bottomHalf)
        self.play(Indicate(semicircle))
        self.remove(bottomHalf)
        self.wait(1)
        
        # Isolate Angle ABC
        EBC_angleLabel = AnnularSector(
                inner_radius=0, outer_radius=0.75,
                angle = Line(B,E).get_angle()-Line(B, C).get_angle(),
                start_angle= Line(B, C).get_angle(),
                fill_opacity = 0.75,
                fill_color = GREEN,
                arc_center = B,
                stroke_width=0.1
            )
        
        EBC_35= Tex("35°", color = GREEN).move_to(EBC_angleLabel.point_from_proportion(0.5)).shift(-0.3 * (EBC_angleLabel.point_from_proportion(0.5) - CE_line.get_center()))
        
        self.play(AE_line.animate.set_stroke(opacity=isolateOpacity),
                  CE_line.animate.set_stroke(opacity=isolateOpacity),
                  BE_line.animate.set_stroke(opacity=1),
                  CAB_angleLabel.animate.set_fill(opacity=isolateOpacity),
                  CAB_25.animate.set_fill(opacity=isolateOpacity),
                  ABE_55.animate.set_fill(opacity=1),
                  ABE_angleLabel.animate.set_fill(opacity=0.75))
        self.wait(1)
        
        self.play(GrowFromPoint(EBC_angleLabel, B))
        self.wait(1)
    
        self.play(Indicate(ABE_55), Indicate(ABE_angleLabel))
        self.wait(1)
        
        self.play(Write(EBC_35))
        self.wait(1)
        
        
        # Isolate ABCD
        self.play(AB_line.animate.set_stroke(opacity=isolateOpacity), 
                  ABC_angleLabel.animate.set_stroke(opacity=isolateOpacity),
                  ABE_angleLabel.animate.set_fill(opacity=isolateOpacity),
                  ABE_55.animate.set_fill(opacity=isolateOpacity),
                  AD_line.animate.set_stroke(opacity=1),
                  DE_line.animate.set_stroke(opacity=1),
                  AE_line.animate.set_stroke(opacity=1),
                  CE_line.animate.set_stroke(opacity=1),
                  D_label.animate.set_fill(opacity=1),
                  DAC_angleLabel.animate.set_fill(opacity=0.75),
                  DAC_x.animate.set_fill(opacity=1))
        
        self.wait(1)
        
        self.play(Indicate(DAC_angleLabel), Indicate(DAC_x))
        self.wait(1)
        self.play(Indicate(EBC_35), Indicate(EBC_angleLabel))
        self.wait(1)
        
        DAC_35 = Tex("35°", color = BLUE).move_to(DAC_angleLabel.point_from_proportion(0.52)).shift(-0.1 * (DAC_angleLabel.point_from_proportion(0.5) - Line(D, E).get_center()))
        self.play(Transform(DAC_x, DAC_35))
        self.wait(1)
        
        # Angles in the same sector
        self.play(Indicate(DAC_angleLabel), Indicate(EBC_angleLabel))
        self.wait(1)
        
        # Second Method - Reset
        self.remove(DAC_x)
        
        DAC_x = MathTex("x", color = BLUE).move_to(DAC_angleLabel.point_from_proportion(0.5)).shift(-0.1 * (DAC_angleLabel.point_from_proportion(0.5) - Line(D, E).get_center()))
        self.play(Transform(DAC_35, DAC_x))
        self.add(DAC_x)
        self.wait(1)
        self.play(AD_line.animate.set_stroke(opacity=1),
                  Unwrite(AEB_100), Unwrite(EBC_35), Unwrite(ABE_55),
                  AEB_angleLabel.animate.scale(0, about_point = E),
                  EBC_angleLabel.animate.scale(0, about_point = B),
                  DAC_angleLabel.animate.set_fill(opacity = 0),
                  DAC_35.animate.set_fill(opacity = 0),
                  ABE_angleLabel.animate.scale(0, about_point = B), 
                  AB_line.animate.set_stroke(opacity=1),
                  DEC_angleLabel.animate.set_fill(opacity=0.75),
                  DEC_100.animate.set_fill(opacity=1),
                  CAB_25.animate.set_fill(opacity=1),
                  CAB_angleLabel.animate.set_fill(opacity=0.75),
                  circle.animate.set_stroke(opacity=1),
                  DAC_x.animate.set_fill(opacity=isolateOpacity))
        
        
        self.wait(1)
        self.play(ABC_angleLabel.animate.set_stroke(opacity= 1))
        self.wait(1)
        
        # Isolate ABC
        self.play(circle.animate.set_stroke(opacity=isolateOpacity),
                  AD_line.animate.set_stroke(opacity=isolateOpacity),
                  DE_line.animate.set_stroke(opacity=isolateOpacity),
                  BE_line.animate.set_stroke(opacity=isolateOpacity),
                  DEC_angleLabel.animate.set_fill(opacity=isolateOpacity),
                  DEC_100.animate.set_fill(opacity=isolateOpacity),
                  D_label.animate.set_fill(opacity=isolateOpacity))
    
        self.wait(1)
        
        # ACB = 65
        ACB_angleLabel = AnnularSector(
                inner_radius=0, outer_radius=0.75,
                angle = Line(C,A).get_angle()-Line(C, B).get_angle(),
                start_angle= Line(C, B).get_angle(),
                fill_opacity = 0.75,
                fill_color = RED,
                arc_center = C,
                stroke_width=0.1
            )
        
        ACB_65= Tex("65°", color = RED).move_to(ACB_angleLabel.point_from_proportion(0.5)).shift(-0.3 * (ACB_angleLabel.point_from_proportion(0.5) - BE_line.get_center()))
        
        self.play(GrowFromPoint(ACB_angleLabel, C), Write(ACB_65))
        self.wait(1)
        
        triangleLines = VGroup(AE_line, CE_line, AB_line, BC_line)
        
        self.play(Indicate(triangleLines))
        self.wait(1)
    
        # ADB = 65
        ADB_angleLabel = AnnularSector(
                inner_radius=0, outer_radius=0.75,
                angle = Line(D,A).get_angle()-Line(D, B).get_angle(),
                start_angle= Line(D, B).get_angle(),
                fill_opacity = 0.75,
                fill_color = RED,
                arc_center = D,
                stroke_width=0.1
            )
        
        ADB_65= Tex("65°", color = RED).move_to(ADB_angleLabel.point_from_proportion(0.5)).shift(-0.3 * (ADB_angleLabel.point_from_proportion(0.5) - AE_line.get_center()))
        
        self.play(GrowFromPoint(ADB_angleLabel, D), Write(ADB_65),
                  AB_line.animate.set_stroke(opacity=isolateOpacity),
                  AD_line.animate.set_stroke(opacity=1),
                  DE_line.animate.set_stroke(opacity=1), 
                  BE_line.animate.set_stroke(opacity=1),
                  ABC_angleLabel.animate.set_stroke(opacity=isolateOpacity),
                  CAB_25.animate.set_fill(opacity=isolateOpacity),
                  CAB_angleLabel.animate.set_fill(opacity=isolateOpacity),
                  D_label.animate.set_fill(opacity=1))
        
        self.wait(1)
        
        self.play(Indicate(ADB_angleLabel), Indicate(ACB_angleLabel))
        self.wait(1)
        
        # AED = 80
        AED_angleLabel = AnnularSector(
                inner_radius=0, outer_radius=0.75,
                angle = 2*PI - (Line(E,D).get_angle()-Line(E, A).get_angle()),
                start_angle= Line(E, D).get_angle(),
                fill_opacity = 0.75,
                fill_color = GREEN,
                arc_center = E,
                stroke_width=0.1
            )
        
        AED_80= Tex("80°", color = GREEN).move_to(AED_angleLabel.point_from_proportion(0.5)).shift(-0.3 * (AED_angleLabel.point_from_proportion(0.5) - AD_line.get_center()))
        
        self.play(GrowFromPoint(AED_angleLabel, E), Write(AED_80),
                  E_label.animate.set_fill(opacity=1),
                  AD_line.animate.set_stroke(opacity=isolateOpacity),
                  BC_line.animate.set_stroke(opacity=isolateOpacity),
                  BE_line.animate.set_stroke(opacity=isolateOpacity),
                  ADB_65.animate.set_fill(opacity=isolateOpacity),
                  ADB_angleLabel.animate.set_fill(opacity=isolateOpacity),
                  ACB_65.animate.set_fill(opacity=isolateOpacity),
                  ACB_angleLabel.animate.set_fill(opacity=isolateOpacity),
                  B_label.animate.set_fill(opacity=isolateOpacity),
                  DEC_100.animate.set_fill(opacity=1),
                  DEC_angleLabel.animate.set_fill(opacity=0.75))
        
        self.wait(1)
    
        # Angles in a straight line
        self.play(Indicate(CA_line), Indicate(AED_angleLabel), Indicate(DEC_angleLabel))
        self.remove(CA_line)
        self.wait(1)
    
    
        # Isolate AED
        self.play(CE_line.animate.set_stroke(opacity=isolateOpacity),
                  AD_line.animate.set_stroke(opacity=1),
                  C_label.animate.set_fill(opacity=isolateOpacity),
                  DEC_angleLabel.animate.set_fill(opacity=isolateOpacity),
                  DEC_100.animate.set_fill(opacity=isolateOpacity),
                  ADB_angleLabel.animate.set_fill(opacity=1),
                  ADB_65.animate.set_fill(opacity=1),
                  DAC_angleLabel.animate.set_fill(opacity=1),
                  DAC_x.animate.set_fill(opacity=1))
    
        self.wait(1)
        
        # DAC = 35
        DAC_35 = Tex("35°", color = BLUE).move_to(DAC_angleLabel.point_from_proportion(0.52)).shift(-0.1 * (DAC_angleLabel.point_from_proportion(0.5) - Line(D, E).get_center()))
        self.play(Transform(DAC_x, DAC_35))
        self.wait(1)
    

        # Third Method - Reset
        self.remove(DAC_x)
        
        DAC_x = MathTex("x", color = BLUE).move_to(DAC_angleLabel.point_from_proportion(0.5)).shift(-0.1 * (DAC_angleLabel.point_from_proportion(0.5) - Line(D, E).get_center()))
        self.play(Transform(DAC_35, DAC_x))
        self.remove(DAC_35)
        self.add(DAC_x)
        self.wait(1)
        
        self.play(circle.animate.set_stroke(opacity=1),
                  AB_line.animate.set_stroke(opacity=1),
                  CE_line.animate.set_stroke(opacity=1),
                  BE_line.animate.set_stroke(opacity=1),
                  BC_line.animate.set_stroke(opacity=1),
                  CAB_angleLabel.animate.set_fill(opacity=1),
                  CAB_25.animate.set_fill(opacity=1),
                  DEC_100.animate.set_fill(opacity=1),
                  DEC_angleLabel.animate.set_fill(opacity=1),
                  Unwrite(ADB_65), Unwrite(AED_80), Unwrite(ACB_65),
                  ADB_angleLabel.animate.scale(0, about_point = D),
                  AED_angleLabel.animate.scale(0, about_point = E),
                  ACB_angleLabel.animate.scale(0, about_point = C),
                  C_label.animate.set_fill(opacity=1),
                  B_label.animate.set_fill(opacity=1),
                  O_dot.animate.set_fill(opacity=1),
                  O_label.animate.set_fill(opacity=1), 
                  DAC_x.animate.set_fill(opacity=isolateOpacity),
                  DAC_angleLabel.animate.set_fill(opacity=isolateOpacity), Uncreate(ABC_angleLabel))
        
        self.wait(1)
    
        # Draw line BO
        BO_line = Line(B, O, color = GREY)
        AO_line = Line(A, O, color = GREY)
        
        
        ABO_angleLabel = AnnularSector(
                inner_radius=0, outer_radius=0.75,
                angle = 2*PI - (Line(B,O).get_angle()-Line(B, A).get_angle()),
                start_angle= Line(B, O).get_angle(),
                fill_opacity = 0.75,
                fill_color = BLUE,
                arc_center = B,
                stroke_width=0.1
            )
        
        ABO_25= Tex("25°", color = BLUE).move_to(ABO_angleLabel.point_from_proportion(0.5)).shift(-0.3 * (ABO_angleLabel.point_from_proportion(0.5) - AO_line.get_center()))
        
        
        
        self.add(AO_line)
        self.play(Create(BO_line),
                  AD_line.animate.set_stroke(opacity=isolateOpacity),
                  DE_line.animate.set_stroke(opacity=isolateOpacity),
                  CE_line.animate.set_stroke(opacity=isolateOpacity),
                  BC_line.animate.set_stroke(opacity=isolateOpacity),
                  BE_line.animate.set_stroke(opacity=isolateOpacity), 
                  AE_line.animate.set_stroke(opacity=isolateOpacity),
                  D_label.animate.set_fill(opacity=isolateOpacity),
                  E_label.animate.set_fill(opacity=isolateOpacity),
                  C_label.animate.set_fill(opacity=isolateOpacity),
                  D_label.animate.set_fill(opacity=isolateOpacity),
                  DEC_angleLabel.animate.set_fill(opacity=isolateOpacity),
                  DEC_100.animate.set_fill(opacity=isolateOpacity),
                  GrowFromPoint(ABO_angleLabel, B),
                  Write(ABO_25))
        self.wait(1)

        # AOB = 130
        AOB_angleLabel = AnnularSector(
                inner_radius=0, outer_radius=0.75,
                angle = Line(O,A).get_angle()-Line(O, B).get_angle(),
                start_angle= Line(O, B).get_angle(),
                fill_opacity = 0.75,
                fill_color = RED,
                arc_center = O,
                stroke_width=0.1
            )
        
        AOB_130= Tex("130°", color = RED).next_to(AOB_angleLabel, DOWN)
        
        self.play(GrowFromPoint(AOB_angleLabel, O), Write(AOB_130))
        self.wait(1)
        
        # Isolate AOBD
        self.play(AB_line.animate.set_stroke(opacity=isolateOpacity),
                  CAB_25.animate.set_fill(opacity=isolateOpacity),
                  CAB_angleLabel.animate.set_fill(opacity=isolateOpacity),
                  ABO_25.animate.set_fill(opacity=isolateOpacity),
                  ABO_angleLabel.animate.set_fill(opacity=isolateOpacity),
                  AD_line.animate.set_stroke(opacity=1),
                  DE_line.animate.set_stroke(opacity=1),
                  BE_line.animate.set_stroke(opacity=1),
                  D_label.animate.set_fill(opacity=1))
        
        self.wait(1)
        
        # ADB = 65
        ADB_angleLabel = AnnularSector(
                inner_radius=0, outer_radius=0.75,
                angle = Line(D,A).get_angle()-Line(D, B).get_angle(),
                start_angle= Line(D, B).get_angle(),
                fill_opacity = 0.75,
                fill_color = RED,
                arc_center = D,
                stroke_width=0.1
            )
        
        ADB_65= Tex("65°", color = RED).move_to(ADB_angleLabel.point_from_proportion(0.5)).shift(-0.1 * (ADB_angleLabel.point_from_proportion(0.5) - AE_line.get_center()))
        
        self.play(GrowFromPoint(ADB_angleLabel, D), Write(ADB_65))
        self.wait(1)
    
        # Angle at the centre
        self.play(Indicate(AOB_angleLabel))
        self.wait(1)
        
        # Angle at circum
        self.play(Indicate(ADB_angleLabel))
        self.wait(1)
        
        # Same as 2
        AED_angleLabel = AnnularSector(
                inner_radius=0, outer_radius=0.75,
                angle = 2*PI - (Line(E,D).get_angle()-Line(E, A).get_angle()),
                start_angle= Line(E, D).get_angle(),
                fill_opacity = 0.75,
                fill_color = GREEN,
                arc_center = E,
                stroke_width=0.1
            )
        
        AED_80= Tex("80°", color = GREEN).move_to(AED_angleLabel.point_from_proportion(0.5)).shift(-0.3 * (AED_angleLabel.point_from_proportion(0.5) - AD_line.get_center()))
        
        self.play(AE_line.animate.set_stroke(opacity=1),
                  BO_line.animate.set_stroke(opacity=isolateOpacity),
                  BE_line.animate.set_stroke(opacity=isolateOpacity),
                  AOB_angleLabel.animate.set_fill(opacity=isolateOpacity), AOB_130.animate.set_fill(opacity=isolateOpacity),
                  C_label.animate.set_fill(opacity=1),
                  DEC_100.animate.set_fill(opacity=1),
                  DEC_angleLabel.animate.set_fill(opacity=0.75),
                  GrowFromPoint(AED_angleLabel, E), Write(AED_80),
                  CE_line.animate.set_stroke(opacity=1),
                  DAC_angleLabel.animate.set_fill(opacity=1),
                  DAC_x.animate.set_fill(opacity=1)                
                  )
        
        
        DAC_35 = Tex("35°", color = BLUE).move_to(DAC_angleLabel.point_from_proportion(0.52)).shift(-0.1 * (DAC_angleLabel.point_from_proportion(0.5) - Line(D, E).get_center()))
        
        
        self.play(CE_line.animate.set_stroke(opacity=isolateOpacity),
                  DEC_angleLabel.animate.set_fill(opacity=isolateOpacity),
                  DEC_100.animate.set_fill(opacity=isolateOpacity),
                  C_label.animate.set_fill(opacity=isolateOpacity),
                  Transform(DAC_x, DAC_35))
    
    
    
        self.wait(1)
        
        
        
        # Reset to Beginning
        lines = VGroup(AD_line, AO_line, AE_line, CE_line, BE_line, BO_line, ABC_angleLabel, DE_line, BC_line, AB_line)
        text = VGroup(ADB_65, AED_80, DAC_35, DAC_x, CAB_25, ABO_25, DEC_100, O_label, A_label, B_label, C_label, D_label, E_label, AOB_130)
        self.play(Unwrite(text), Uncreate(lines),
                  AED_angleLabel.animate.scale(0, about_point = E),
                  ADB_angleLabel.animate.scale(0, about_point = D),
                  DAC_angleLabel.animate.scale(0, about_point = A),
                  CAB_angleLabel.animate.scale(0, about_point = A),
                  ABO_angleLabel.animate.scale(0, about_point = B),
                  DEC_angleLabel.animate.scale(0, about_point = E),
                  Uncreate(O_dot),
                  AOB_angleLabel.animate.scale(0, about_point = O),)
        self.wait(1)
        