from manim import *

class CreateCircle(Scene):
    def construct(self):
        
        # VARIABLES
        dotRadius = 0
        circleRadius = 3
        fontSize = 72
        isolateOpacity = 0.15
        
        GREY = "#4B4E53"
        
        circle = Circle(radius = circleRadius, color = GREY)
        
        A = circle.point_at_angle(np.deg2rad(110))
        B = circle.point_at_angle(np.deg2rad(10))
        C = circle.point_at_angle(np.deg2rad(250))
        O = circle.get_center()
        F = circle.point_at_angle(np.deg2rad(250-180))
        
        radius_vectorC = C - circle.get_center()
        perp_directionC = normalize(rotate_vector(radius_vectorC, PI/2))
        
        line_length = 5
        
        cStart = C - perp_directionC * line_length/2
        cEnd = C + perp_directionC * line_length/2
        
        DCE_line = Line(cStart, cEnd, color = GREY)
        
        D = DCE_line.get_start()
        E = DCE_line.get_end()
        
        A_label = MathTex("A", color = GREY).next_to(A, UL)
        B_label = MathTex("B", color = GREY).next_to(B, RIGHT)
        C_label = MathTex("C", color = GREY).next_to(C, DOWN)
        O_label = MathTex("O", color = GREY).next_to(O, LEFT)
        F_label = MathTex("F", color = GREY).next_to(F, UP)
        D_label = MathTex("D", color = GREY).next_to(D, LEFT)
        E_label = MathTex("E", color = GREY).next_to(E, RIGHT)
        
        AC_line = Line(A, C, color = GREY)
        AB_line = Line(A, B, color = GREY)
        BC_line = Line(B, C, color = GREY)
        FC_line = Line(F, C, color = GREY)
        FB_line = Line(F, B, color = GREY)

        # Start
        shapeLines = VGroup(AC_line, AB_line, BC_line, DCE_line)
        shapeLabels = VGroup(A_label, B_label, C_label, D_label, E_label)
        self.add(circle, shapeLines, shapeLabels)
        
        # Tanget Angles
        BCE_angleLabel = AnnularSector(
            inner_radius=0, outer_radius=0.75,
                angle = Line(C, E).get_angle() - Line(C, B).get_angle(),
                start_angle=Line(C, B).get_angle(),
                fill_opacity = 0.75,
                fill_color = RED,
                arc_center = C,
                stroke_width=0.1
        )
        
        BAC_angleLabel = AnnularSector(
            inner_radius=0, outer_radius=0.75,
                angle = Line(A, C).get_angle() - Line(A, B).get_angle(),
                start_angle=Line(A, B).get_angle(),
                fill_opacity = 0.75,
                fill_color = RED,
                arc_center = A,
                stroke_width=0.1
        )
        
        ACD_angleLabel = AnnularSector(
            inner_radius=0, outer_radius=0.75,
                angle = Line(C, D).get_angle() - Line(C, A).get_angle(),
                start_angle=Line(C, A).get_angle(),
                fill_opacity = 0.75,
                fill_color = GREEN,
                arc_center = C,
                stroke_width=0.1
        )
        
        
        ABC_angleLabel = AnnularSector(
            inner_radius=0, outer_radius=0.75,
                angle = 2*PI - (Line(B, A).get_angle() - Line(B, C).get_angle()),
                start_angle=Line(B, A).get_angle(),
                fill_opacity = 0.75,
                fill_color = GREEN,
                arc_center = B,
                stroke_width=0.1
        )
        
        self.play(GrowFromPoint(BCE_angleLabel, C), GrowFromPoint(BAC_angleLabel, A), GrowFromPoint(ACD_angleLabel, C), GrowFromPoint(ABC_angleLabel, B), rate_func = smooth)
        self.wait(1)
        
        # BCE and BAC
        self.play(Indicate(BCE_angleLabel))
        self.wait(1)
        self.play(Indicate(BAC_angleLabel))
        self.wait(1)
        
        # ACD and ABC
        self.play(Indicate(ACD_angleLabel))
        self.wait(1)
        self.play(Indicate(ABC_angleLabel))
        self.wait(1)
        
        
        # Undraw ACD and ABC
        self.play(ABC_angleLabel.animate.scale(0, about_point = B), ACD_angleLabel.animate.scale(0, about_point = C), rate_func = smooth)
        self.wait(1)
        
        # Label BAC as x
        BAC_x = MathTex("x", color = RED).move_to(BAC_angleLabel.point_from_proportion(0.5)).shift(-0.1 * (BAC_angleLabel.point_from_proportion(0.5) - BC_line.get_center()))
        
        self.play(Write(BAC_x), rate_func = smooth)
        self.wait(1)
        
        # BCE = ?
        BCE_1 = MathTex("?", color = RED).move_to(BCE_angleLabel.point_from_proportion(0.5)).shift(-0.2 * (BCE_angleLabel.point_from_proportion(0.5) - circle.point_at_angle(np.deg2rad(-45))))
        
        self.play(Write(BCE_1), rate_func = smooth)
        self.wait(1)
        
        # Draw lines
        CF_line = Line(C, F, color = GREY)
        FB_line = Line(F, B, color = GREY)
        O_dot = Dot(O, 0.05, color = GREY)
        
        self.play(Create(CF_line), Write(F_label),Write(O_label),Create(O_dot), rate_func = smooth)
        self.wait(1)
        self.play(Create(FB_line), rate_func = smooth)
        self.wait(1)
        
        # Triangle in Semicircle 
        FBC_shapeLines = VGroup(FC_line, BC_line, FB_line)
        FC_arc = Arc(circleRadius, np.deg2rad(250-180), -PI, color = GREY)
        semicircle_shapeLines = VGroup(FC_arc, FC_line)
        
        self.play(Indicate(FBC_shapeLines))
        self.wait(1)
        self.play(Indicate(semicircle_shapeLines))
        self.remove(FC_arc)
        self.wait(1)
        
        # CBF = 90 deg
        FBC_angleLabel = RightAngle(FB_line, BC_line, length=0.4, color = GREY).rotate(-PI/2, about_point=B)
        
        self.play(Create(FBC_angleLabel), rate_func = smooth)
        self.wait(1)
        
        
        # Isolate ACBF
        self.play(circle.animate.set_stroke(opacity=isolateOpacity),
                  DCE_line.animate.set_stroke(opacity=isolateOpacity),
                  BC_line.animate.set_stroke(opacity=isolateOpacity),
                  FBC_angleLabel.animate.set_stroke(opacity=isolateOpacity),
                  D_label.animate.set_fill(opacity=isolateOpacity),
                  E_label.animate.set_fill(opacity=isolateOpacity),
                  BCE_angleLabel.animate.set_fill(opacity=isolateOpacity),
                  BCE_1.animate.set_fill(opacity=isolateOpacity), rate_func = smooth)
        
        
        
        # CFB = x
        
        CFB_angleLabel = AnnularSector(
            inner_radius=0, outer_radius=0.75,
                angle = Line(F, C).get_angle() - Line(F, B).get_angle(),
                start_angle=Line(F, B).get_angle(),
                fill_opacity = 0.75,
                fill_color = RED,
                arc_center = F,
                stroke_width=0.1
        )
        
        CFB_x = MathTex("x", color = RED).move_to(CFB_angleLabel.point_from_proportion(0.5)).shift(-0.1 * (CFB_angleLabel.point_from_proportion(0.5) - BC_line.get_center()))
        
        self.play(GrowFromPoint(CFB_angleLabel, F), Write(CFB_x), rate_func = smooth)
        self.wait(1)
        
        # Isolate Triangle FBC
        self.play(AB_line.animate.set_stroke(opacity=isolateOpacity),
                  AC_line.animate.set_stroke(opacity=isolateOpacity),
                  BC_line.animate.set_stroke(opacity=1),
                  FBC_angleLabel.animate.set_stroke(opacity=1),
                  A_label.animate.set_fill(opacity=isolateOpacity),
                  BAC_angleLabel.animate.set_fill(opacity=isolateOpacity),
                  BAC_x.animate.set_fill(opacity=isolateOpacity), rate_func = smooth)
        
        
        
        # FBC = 90-x
        FCB_angleLabel = AnnularSector(
            inner_radius=0, outer_radius=0.75,
                angle = Line(C, F).get_angle() - Line(C, B).get_angle(),
                start_angle=Line(C, B).get_angle(),
                fill_opacity = 0.75,
                fill_color = GREEN,
                arc_center = C,
                stroke_width=0.1
        )
        
        FCB_x = MathTex("90-x", color = GREEN).move_to(FCB_angleLabel.point_from_proportion(0.5)).shift(-0.1 * (FCB_angleLabel.point_from_proportion(0.5) - AB_line.get_center()))
        
        self.play(GrowFromPoint(FCB_angleLabel, C), Write(FCB_x), rate_func = smooth)
        self.wait(1)
        
        # Isolating FCE
        self.play(FB_line.animate.set_stroke(opacity=isolateOpacity),
                  FBC_angleLabel.animate.set_stroke(opacity=isolateOpacity),
                  DCE_line.animate.set_stroke(opacity=1),
                  E_label.animate.set_fill(opacity=1),
                  CFB_angleLabel.animate.set_fill(opacity=isolateOpacity),
                  CFB_x.animate.set_fill(opacity=isolateOpacity),
                  BCE_angleLabel.animate.set_fill(opacity=0.75),
                  BCE_1.animate.set_fill(opacity=1),
                  D_label.animate.set_fill(opacity=1), rate_func = smooth)
        
        self.wait(1)
        
        # FBC and BCE = FCE
        self.play(Indicate(FCB_angleLabel))
        self.wait(1)
        self.play(Indicate(BCE_angleLabel))
        self.wait(1)
        self.play(Indicate(VGroup(FCB_angleLabel, BCE_angleLabel)))
        self.wait(1)    
        
        
        # DCE is tangent
        self.play(Indicate(DCE_line))
        self.wait(1)
             
        
        # FCE = 90
        FCE_angleLabel = RightAngle(FC_line, DCE_line, length=0.4, color = GREY).rotate(PI/2, about_point=C)
        
        self.play(GrowFromPoint(FCE_angleLabel, C), rate_func = smooth)
        self.wait(1)
        
        # BCE = x
        BCE_2 = MathTex("x", color = RED).move_to(BCE_angleLabel.point_from_proportion(0.5)).shift(-0.2 * (BCE_angleLabel.point_from_proportion(0.5) - circle.point_at_angle(np.deg2rad(-45))))
        self.play(Transform(BCE_1, BCE_2), rate_func = smooth)
        self.wait(1)
        
        # Similar for ACD and ABC
        uncreateGroup1 = VGroup(FB_line, FBC_angleLabel, FCE_angleLabel)
        
        
        FA_line = Line(F, A, color =GREY)
        ACD_angleLabel = AnnularSector(
            inner_radius=0, outer_radius=0.75,
                angle = Line(C, D).get_angle() - Line(C, A).get_angle(),
                start_angle=Line(C, A).get_angle(),
                fill_opacity = 0.75,
                fill_color = RED,
                arc_center = C,
                stroke_width=0.1
        )
        
        
        ABC_angleLabel = AnnularSector(
            inner_radius=0, outer_radius=0.75,
                angle = 2*PI - (Line(B, A).get_angle() - Line(B, C).get_angle()),
                start_angle=Line(B, A).get_angle(),
                fill_opacity = 0.75,
                fill_color = RED,
                arc_center = B,
                stroke_width=0.1
        )
        
        AFC_angleLabel = AnnularSector(
            inner_radius=0, outer_radius=0.75,
                angle = 2*PI - (Line(F, A).get_angle() - Line(F, C).get_angle()),
                start_angle=Line(F, A).get_angle(),
                fill_opacity = 0.75,
                fill_color = RED,
                arc_center = F,
                stroke_width=0.1
        )
        
        
        FCA_angleLabel = AnnularSector(
            inner_radius=0, outer_radius=0.75,
                angle = Line(C, A).get_angle() - Line(C, F).get_angle(),
                start_angle=Line(C, F).get_angle(),
                fill_opacity = 0.75,
                fill_color = GREEN,
                arc_center = C,
                stroke_width=0.1
        )
        
        FAC_angleLabel = RightAngle(FA_line, AC_line, length = 0.4, color = GREY).rotate(PI/2, about_point=A)
        FCD_angleLabel = RightAngle(FC_line, DCE_line, length= 0.4, color = GREY).rotate(PI, about_point = C)
        
        ABC_x = MathTex("x", color = RED).move_to(ABC_angleLabel.point_from_proportion(0.5)).shift(-0.2 * (ABC_angleLabel.point_from_proportion(0.5) - FC_line.get_center()))
        
        FCA_x = MathTex("90-x", color = GREEN).move_to(FCA_angleLabel.point_from_proportion(0.5)).shift(-0.3 * (FCA_angleLabel.point_from_proportion(0.5) - FC_line.get_center()))
        
        ACD_x = MathTex("x", color = RED).move_to(ACD_angleLabel.point_from_proportion(0.5)).shift(-0.1 * (ACD_angleLabel.point_from_proportion(0.5) - circle.point_at_angle(np.deg2rad(155))))
        
        AFC_x = MathTex("x", color = RED).move_to(AFC_angleLabel.point_from_proportion(0.5)).shift(-0.2 * (AFC_angleLabel.point_from_proportion(0.5) - AC_line.get_center()))
        
        self.remove(BCE_1)
        self.play(Uncreate(FB_line),
                  CFB_angleLabel.animate.scale(0, about_point = F),
                  BCE_angleLabel.animate.scale(0, about_point = C),
                  FCB_angleLabel.animate.scale(0, about_point = C),
                  BAC_angleLabel.animate.scale(0, about_point = A),
                  Create(FA_line),
                  GrowFromPoint(ABC_angleLabel, B), GrowFromPoint(ACD_angleLabel, C), GrowFromPoint(AFC_angleLabel, F),
                  GrowFromPoint(FCA_angleLabel, C),
                  TransformMatchingShapes(FBC_angleLabel, FAC_angleLabel), TransformMatchingShapes(FCE_angleLabel, FCD_angleLabel),
                  AB_line.animate.set_stroke(opacity = 1),
                  AC_line.animate.set_stroke(opacity = 1),
                  A_label.animate.set_fill(opacity = 1),
                  TransformMatchingShapes(BAC_x, ABC_x),
                  TransformMatchingShapes(FCB_x, FCA_x),
                  TransformMatchingShapes(BCE_2, ACD_x),
                  TransformMatchingShapes(CFB_x, AFC_x), circle.animate.set_stroke(opacity = 1), rate_func = smooth)
        
        self.wait(1)
        
        # Reset
        BAC_angleLabel = AnnularSector(
            inner_radius=0, outer_radius=0.75,
                angle = Line(A, C).get_angle() - Line(A, B).get_angle(),
                start_angle=Line(A, B).get_angle(),
                fill_opacity = 0.75,
                fill_color = RED,
                arc_center = A,
                stroke_width=0.1
        )
        BAC_x.set_fill(opacity =1)
        uncreateGroup2 = VGroup(FAC_angleLabel, FCD_angleLabel, CF_line, FA_line, FC_line)
        FCE_angleLabel = RightAngle(FC_line, DCE_line, length=0.4, color = GREY).rotate(PI/2, about_point=C)
        
        BCE_angleLabel = AnnularSector(
            inner_radius=0, outer_radius=0.75,
                angle = Line(C, E).get_angle() - Line(C, B).get_angle(),
                start_angle=Line(C, B).get_angle(),
                fill_opacity = 0.75,
                fill_color = RED,
                arc_center = C,
                stroke_width=0.1
        )
        
        BCE_1 = MathTex("?", color = RED).move_to(BCE_angleLabel.point_from_proportion(0.5)).shift(-0.2 * (BCE_angleLabel.point_from_proportion(0.5) - circle.point_at_angle(np.deg2rad(-45))))
        
        self.play(Uncreate(uncreateGroup2),
                  AFC_angleLabel.animate.scale(0, about_point = F),
                  ABC_angleLabel.animate.scale(0, about_point = B),
                  FCA_angleLabel.animate.scale(0, about_point = C),
                  ACD_angleLabel.animate.scale(0, about_point = C),
                  Unwrite(VGroup(F_label, ABC_x, FCA_x, ACD_x)),
                  GrowFromPoint(BAC_angleLabel, A),
                  TransformMatchingShapes(AFC_x, BAC_x),
                  GrowFromPoint(BCE_angleLabel, C),
                  Write(BCE_1), rate_func = smooth)
        self.wait(1)
        
        # Draw BO and CO
        BO_line = Line(B, O, color = GREY)
        CO_line = Line(C, O, color = GREY)
        
        self.play(Create(BO_line) , Create(CO_line), Create(FCE_angleLabel), rate_func = smooth)
        self.wait(1)
        
        # BOC = 2x
        BOC_angleLabel = AnnularSector(
            inner_radius=0, outer_radius=0.75,
                angle = Line(O, B).get_angle() - Line(O, C).get_angle(),
                start_angle=Line(O, C).get_angle(),
                fill_opacity = 0.75,
                fill_color = RED,
                arc_center = O,
                stroke_width=0.1
        )
        
        BOC_2x = MathTex("2x", color = RED).move_to(BOC_angleLabel.point_from_proportion(0.5)).shift(-0.5 * (BOC_angleLabel.point_from_proportion(0.5) - BC_line.get_center()))
        
        self.play(GrowFromPoint(BOC_angleLabel, O), Write(BOC_2x), rate_func = smooth)
        self.wait(1)
        
        # Centre rule
        self.play(Indicate(BOC_angleLabel))
        self.wait(1)
        
        self.play(Indicate(BAC_angleLabel))
        self.wait(1)
        
        # Base Angles
        OCB_angleLabel = AnnularSector(
            inner_radius=0, outer_radius=0.75,
                angle = Line(C, O).get_angle() - Line(C, B).get_angle(),
                start_angle=Line(C, B).get_angle(),
                fill_opacity = 0.75,
                fill_color = GREEN,
                arc_center = C,
                stroke_width=0.1
        )
        
        OCB_y = MathTex("y", color = GREEN).move_to(OCB_angleLabel.point_from_proportion(0.5)).shift(-0.1 * (OCB_angleLabel.point_from_proportion(0.5) - BO_line.get_center()))
        
        OBC_angleLabel = AnnularSector(
            inner_radius=0, outer_radius=0.75,
                angle = Line(B, O).get_angle() - Line(B, C).get_angle(),
                start_angle=Line(B, C).get_angle(),
                fill_opacity = 0.75,
                fill_color = GREEN,
                arc_center = B,
                stroke_width=0.1
        )
        
        OBC_y = MathTex("y", color = GREEN).move_to(OBC_angleLabel.point_from_proportion(0.5)).shift(-0.1 * (OBC_angleLabel.point_from_proportion(0.5) - CO_line.get_center()))
        
        
        self.play(GrowFromPoint(OCB_angleLabel, C), GrowFromPoint(OBC_angleLabel, B),
                  Write(VGroup(OBC_y, OCB_y)), rate_func = smooth)
        self.wait(1)
        
        # Point G
        G = BC_line.get_center()
        GO_line = Line(O, G, color = GREY)
        G_label = MathTex("G", color = GREY).next_to(G, DR)
        
        COG_x = MathTex("x", color= RED).move_to(BOC_angleLabel.point_from_proportion(0.25)).shift(-0.4 * (BOC_angleLabel.point_from_proportion(0.25) - BC_line.get_center()))
        BOG_x = MathTex("x", color= RED).move_to(BOC_angleLabel.point_from_proportion(0.75)).shift(-0.4 * (BOC_angleLabel.point_from_proportion(0.75) - BC_line.get_center()))
        
                
        
        self.play(Create(GO_line), Write(G_label),
                  TransformMatchingShapes(BOC_2x, COG_x),
                  Write(BOG_x), rate_func = smooth)
        self.wait(1)
        
        
        
        # Two right angles
        OGB_angleLabel = RightAngle(GO_line, BC_line, length = 0.4,  color = GREY).rotate(PI, about_point=G)
        OGC_angleLabel = RightAngle(GO_line, BC_line, length = 0.4, color = GREY).rotate(-PI/2, about_point=G)
        
        self.play(Create(OGC_angleLabel), Create(OGB_angleLabel), rate_func = smooth)
        self.wait(1)
        
        # Isolate OGC
        CG_line = Line(C, G, color = GREY)
        BG_line = Line(B, G, color = GREY)
        self.add(CG_line, BG_line)
        self.remove(BC_line)
        
        COG_angleLabel = AnnularSector(
            inner_radius=0, outer_radius=0.75,
                angle = Line(O, C).get_angle() - Line(O, G).get_angle(),
                start_angle=Line(O, G).get_angle(),
                fill_opacity = 0.75,
                fill_color = RED,
                arc_center = O,
                stroke_width=0.1
        )
        
        BOG_angleLabel = AnnularSector(
            inner_radius=0, outer_radius=0.75,
                angle = Line(O, B).get_angle() - Line(O, G).get_angle(),
                start_angle=Line(O, G).get_angle(),
                fill_opacity = 0.75,
                fill_color = RED,
                arc_center = O,
                stroke_width=0.1
        )
        
        self.add(COG_angleLabel, BOG_angleLabel)
        self.remove(BOC_angleLabel)
        
        
        self.play(AC_line.animate.set_stroke(opacity = isolateOpacity),
                  AB_line.animate.set_stroke(opacity = isolateOpacity),
                  BG_line.animate.set_stroke(opacity = isolateOpacity),
                  DCE_line.animate.set_stroke(opacity = isolateOpacity),
                  OGB_angleLabel.animate.set_stroke(opacity = isolateOpacity),
                  A_label.animate.set_fill(opacity = isolateOpacity),
                  OBC_angleLabel.animate.set_fill(opacity = isolateOpacity),
                  OBC_y.animate.set_fill(opacity = isolateOpacity),
                  A_label.animate.set_fill(opacity = isolateOpacity),
                  B_label.animate.set_fill(opacity = isolateOpacity),
                  BCE_angleLabel.animate.set_fill(opacity = isolateOpacity),
                  BCE_1.animate.set_fill(opacity = isolateOpacity),
                  D_label.animate.set_fill(opacity = isolateOpacity),
                  E_label.animate.set_fill(opacity = isolateOpacity),
                  BAC_angleLabel.animate.set_fill(opacity = isolateOpacity),
                  BAC_x.animate.set_fill(opacity = isolateOpacity),
                  BO_line.animate.set_stroke(opacity = isolateOpacity),
                  circle.animate.set_stroke(opacity=isolateOpacity),
                  BOG_angleLabel.animate.set_fill(opacity = isolateOpacity),
                  COG_x.animate.set_fill(opacity = isolateOpacity),
                  FCE_angleLabel.animate.set_fill(opacity = isolateOpacity), rate_func = smooth)
        
        self.wait(1)
        
        # Isolating OCE
        self.play(GO_line.animate.set_stroke(opacity = isolateOpacity),
                  DCE_line.animate.set_stroke(opacity = 1),
                  OGC_angleLabel.animate.set_stroke(opacity = isolateOpacity),
                  COG_angleLabel.animate.set_fill(opacity = isolateOpacity),
                  BOG_x.animate.set_fill(opacity = isolateOpacity),
                  D_label.animate.set_fill(opacity = 1),
                  E_label.animate.set_fill(opacity = 1),
                  BCE_1.animate.set_fill(opacity = 1),
                  BCE_angleLabel.animate.set_fill(opacity = 1),
                  FCE_angleLabel.animate.set_stroke(opacity = 1))
        self.wait(1)
        
        # OCG AND BCE
        self.play(Indicate(OCB_angleLabel))
        self.wait(1)
        self.play(Indicate(BCE_angleLabel))
        self.wait(1)
        
        # BCE = x
        BCE_2 = MathTex("x", color = RED).move_to(BCE_angleLabel.point_from_proportion(0.5)).shift(-0.2 * (BCE_angleLabel.point_from_proportion(0.5) - circle.point_at_angle(np.deg2rad(-45))))
        self.play(Transform(BCE_1, BCE_2), rate_func = smooth)
        self.wait(1)
        
        # Reset whole
        # self.remove(O_dot)
        self.play(Uncreate(VGroup(BO_line, CO_line, O_dot, GO_line, OGC_angleLabel, OGB_angleLabel, FCE_angleLabel)),
                  Unwrite(VGroup(BAC_x, BOG_x, COG_x, OBC_y, OCB_y, BCE_2, O_label, G_label, BCE_1)),
                  circle.animate.set_stroke(opacity=1),
                  A_label.animate.set_fill(opacity=1),
                  B_label.animate.set_fill(opacity=1),
                  BAC_angleLabel.animate.scale(0, about_point = A),
                  COG_angleLabel.animate.scale(0, about_point = O),
                  BOG_angleLabel.animate.scale(0, about_point = O),
                  OCB_angleLabel.animate.scale(0, about_point = C),
                  BCE_angleLabel.animate.scale(0, about_point = C),
                  OBC_angleLabel.animate.scale(0, about_point = B),
                  AB_line.animate.set_stroke(opacity = 1),
                  AC_line.animate.set_stroke(opacity = 1),
                  BG_line.animate.set_stroke(opacity = 1),
                  Uncreate(O_dot), rate_func = smooth)
        
        self.wait(1)