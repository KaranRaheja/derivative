from manim import *

class CreateCircle(Scene):
    def construct(self):
        
        # VARIABLES
        dotRadius = 0
        circleRadius = 3
        
        GREY = "#4B4E53"
        
        circle = Circle(radius = circleRadius, stroke_width = 8, stroke_color = GREY)
        
        A = circle.point_at_angle(PI + 0.5)
        B = circle.point_at_angle(PI/2+0.2)
        C = circle.point_at_angle(-0.4)
        D = circle.point_at_angle(3*PI/2)
        O = circle.get_center()
        
        A_dot = always_redraw( lambda : Dot(A, dotRadius))
        B_dot = always_redraw( lambda : Dot(B, dotRadius))
        C_dot = always_redraw( lambda : Dot(C, dotRadius))
        D_dot = always_redraw( lambda : Dot(D, dotRadius))
        O_dot = always_redraw( lambda : Dot(O, dotRadius))
        
        AB_line = always_redraw(lambda: Line(A_dot.get_center(), B_dot.get_center(), color = GREY))
        BC_line = always_redraw(lambda: Line(B_dot.get_center(), C_dot.get_center(), color = GREY))
        DA_line = always_redraw(lambda: Line(D_dot.get_center(), A_dot.get_center(), color = GREY))
        CD_line = always_redraw(lambda: Line(C_dot.get_center(), D_dot.get_center(), color = GREY))
        shapeLines = VGroup(AB_line, BC_line, CD_line, DA_line)
        
        A_label = Text("A", color = GREY).next_to(A_dot, LEFT, buff = 0.2)
        B_label = always_redraw( lambda : Text("B", color = GREY).next_to(B_dot, UP, buff = 0.2))
        C_label = Text("C", color = GREY).next_to(C_dot, RIGHT, buff = 0.2)
        D_label = Text("D", color = GREY).next_to(D_dot, DOWN, buff = 0.2)
        O_label = Text("O", color = GREY).next_to(O_dot, DOWN, buff = 0.2)
        shapeLabels = VGroup(A_label, B_label, C_label, D_label)
        
        AO_line = Line(A, O, color = GREY)
        CO_line = Line(C, O, color = GREY)
        centreLines = VGroup(AO_line, CO_line)
        
        # ABCD are points with centre O
        self.add(circle)
        self.play(Create(shapeLines), Write(shapeLabels))
        self.wait(1)
        self.play(Create(centreLines), Write(O_label))
        self.wait(1)
        
        # ADC = 118
        ADC_angleLabel = AnnularSector(
                inner_radius=0, outer_radius=0.75,
                angle = Line(A, D).get_angle() - Line(C, D).get_angle(),
                start_angle= Line(D, C).get_angle(),
                fill_opacity = 0.75,
                fill_color = RED,
                arc_center = D_dot.get_center(),
                stroke_width=0.1
            )
        print(np.rad2deg(Line(A, D).get_angle() - Line(C, D).get_angle()))
        ADC_116 = Tex(r"116°", color = RED).next_to(ADC_angleLabel, UP)
        self.play(GrowFromPoint(ADC_angleLabel, D), Write(ADC_116))
        self.wait(1)
        
        # What is AOC?
        AOC_angleLabel = AnnularSector(
                inner_radius=0, outer_radius=0.75,
                angle = Line(O, C).get_angle() - Line(O, A).get_angle(),
                start_angle= Line(O, A).get_angle(),
                fill_opacity = 0.75,
                fill_color = BLUE,
                arc_center = O_dot.get_center(),
                stroke_width=0.1
            )        
        
        AOC_x = MathTex("x", color = BLUE).next_to(AOC_angleLabel, DOWN)
        
        self.play(GrowFromPoint(AOC_angleLabel, O), Write(AOC_x))
        self.wait(1)
        
        # Hightlight ABCD
        self.play(Indicate(shapeLines))
        self.wait(1)
        
        # Opposing Angles
        ABC_angleLabel = AnnularSector(
                inner_radius=0, outer_radius=0.75,
                angle = Line(B, C).get_angle() - Line(B, A).get_angle(),
                start_angle= Line(B, A).get_angle(),
                fill_opacity = 0.75,
                fill_color = GREEN,
                arc_center = B_dot.get_center(),
                stroke_width=0.1
            )
        
        self.play(GrowFromPoint(ABC_angleLabel, B))
        self.play(Indicate(ABC_angleLabel, about_point = B), Indicate(ADC_angleLabel, about_point = D))
        self.wait(1)
        
        # ABC = 58
        ABC_58 = Tex(r"64°", color = GREEN).next_to(ABC_angleLabel, DOWN)
        self.play(Write(ABC_58))
        self.wait(1)
        
        # Highlight AOC
        AOC = VGroup(AOC_angleLabel, AOC_x)
        self.play(Indicate(AOC, about_point = O))
        self.wait(1)
        
        # Highlight ABC
        ABC = VGroup(ABC_58, ABC_angleLabel)
        self.play(Indicate(ABC, about_point = B))
        self.wait(1)
        
        # x = 116
        AOC_116 = Tex(r"128°", color = BLUE).next_to(AOC_angleLabel, DOWN)
        self.play(Transform(AOC_x, AOC_116))
        self.wait(1)
        
        # Reset
        angleText = VGroup(ABC_58, ADC_116, AOC_116, AOC_x)
        self.play(Uncreate(shapeLines), Unwrite(shapeLabels), Unwrite(O_label), Uncreate(centreLines),
                  ABC_angleLabel.animate.scale(0, about_point = B), AOC_angleLabel.animate.scale(0, about_point = O), ADC_angleLabel.animate.scale(0, about_point = D),
                  Unwrite(angleText))
        # self.remove(AOC_x)
        self.wait(1)
        self.remove(circle)
        
        # Equations
        opposingAnglesText_1 = Tex(r"ABC + 116° = 180°", color = GREY, substrings_to_isolate = [r"ABC", r"116°"])
        opposingAnglesText_1.set_color_by_tex(r"ABC", color = GREEN)
        opposingAnglesText_1.set_color_by_tex(r"116°", color = RED)
        
        opposingAnglesText_2 = Tex(r"ABC = 180°-116°", color = GREY, substrings_to_isolate = [r"ABC", r"116°"])
        opposingAnglesText_2.set_color_by_tex(r"ABC", color = GREEN)
        opposingAnglesText_2.set_color_by_tex(r"116°", color = RED)
        
        opposingAnglesText_3 = Tex(r"ABC = 64°", color = GREY, substrings_to_isolate = [r"ABC", r"64°"])
        opposingAnglesText_3.set_color_by_tex(r"ABC", color = GREEN)
        opposingAnglesText_3.set_color_by_tex(r"64°", color = GREEN)
        
        self.play(TransformMatchingShapes(opposingAnglesText_1, opposingAnglesText_2))
        self.wait(1)
        self.play(TransformMatchingShapes(opposingAnglesText_2, opposingAnglesText_3))
        self.wait(1)
        
        opposingAnglesText = VGroup(opposingAnglesText_1, opposingAnglesText_2, opposingAnglesText_3)
        self.play(FadeOut(opposingAnglesText_3))
        self.wait(1)
        
        # Angles at the centre
        anglesAtTheCentre_1 = Tex(r"x = 2 $\times$ 64°", color = GREY, substrings_to_isolate = [r"x", r"64°"])
        anglesAtTheCentre_1.set_color_by_tex(r"x", color = BLUE)
        anglesAtTheCentre_1.set_color_by_tex(r"64°", color = GREEN)
        
        
        anglesAtTheCentre_2 = Tex(r"x = 128°", color = GREY, substrings_to_isolate = [r"x", r"128°"])
        anglesAtTheCentre_2.set_color_by_tex(r"x", color = BLUE)
        anglesAtTheCentre_2.set_color_by_tex(r"128°", color = BLUE)
        
        self.play(TransformMatchingShapes(anglesAtTheCentre_1, anglesAtTheCentre_2))
        self.wait(1)
        
        # # Opposing angles
        # angleRadius = 0.75
        # ABC_angleLabel = AnnularSector(
        #         inner_radius=0, outer_radius=angleRadius,
        #         angle = Line(B, C).get_angle() - Line(B, A).get_angle(),
        #         start_angle= Line(B, A).get_angle(),
        #         fill_opacity = 0.75,
        #         fill_color = RED,
        #         arc_center = B_dot.get_center(),
        #         stroke_width=0.1
        #     )
        # ADC_angleLabel = AnnularSector(
        #         inner_radius=0, outer_radius=angleRadius,
        #         angle = Line(A, D).get_angle() - Line(C, D).get_angle(),
        #         start_angle= Line(D, C).get_angle(),
        #         fill_opacity = 0.75,
        #         fill_color = GREEN,
        #         arc_center = D_dot.get_center(),
        #         stroke_width=0.1
        #     )
        # self.play(GrowFromPoint(ABC_angleLabel, B), GrowFromPoint(ADC_angleLabel, D))
        # self.wait(1)
        
        # BAD_angleLabel = AnnularSector(
        #         inner_radius=0, outer_radius=angleRadius,
        #         angle = Line(A, B).get_angle() - Line(A, D).get_angle(),
        #         start_angle= Line(A, D).get_angle(),
        #         fill_opacity = 0.75,
        #         fill_color = RED,
        #         arc_center = A_dot.get_center(),
        #         stroke_width=0.1
        #     )
        # BCD_angleLabel = AnnularSector(
        #         inner_radius=0, outer_radius=angleRadius,
        #         angle = Line(C, D).get_angle() - Line(C, B).get_angle(),
        #         start_angle= Line(C, B).get_angle(),
        #         fill_opacity = 0.75,
        #         fill_color = GREEN,
        #         arc_center = C_dot.get_center(),
        #         stroke_width=0.1
        #     )
        # self.play(ABC_angleLabel.animate.scale(0, about_point = B), ADC_angleLabel.animate.scale(0, about_point = D),GrowFromPoint(BAD_angleLabel, A), GrowFromPoint(BCD_angleLabel, C))
        # self.wait(1)
        # self.play(BAD_angleLabel.animate.scale(0, about_point = A), BCD_angleLabel.animate.scale(0, about_point = C))
        # self.wait(1)
        
        # self.remove(ABC_angleLabel, ADC_angleLabel, BAD_angleLabel, BCD_angleLabel)
        
        # # Drawing Lines to the centre

        # self.wait(1)

        # # ABCO
        # ABCO = VGroup(AB_line, BC_line, AO_line, CO_line)
        # self.play(Indicate(ABCO))
        # self.wait(1)
        
        # # ADCO
        # ACDO = VGroup(DA_line, CD_line, AO_line, CO_line)
        # self.play(Indicate(ACDO))
        # self.wait(1)
        
        # # Major AOC = x
        # AOC_angleLabel_major = AnnularSector(
        #         inner_radius=0, outer_radius=angleRadius,
        #         angle = 2*PI - (Line(O, C).get_angle() - Line(O, A).get_angle()),
        #         start_angle= Line(O, C).get_angle(),
        #         fill_opacity = 0.75,
        #         fill_color = GREEN,
        #         arc_center = O_dot.get_center(),
        #         stroke_width=0.1
        #     )
        
        
        # AOC_x = MathTex("x", color = GREEN).next_to(AOC_angleLabel_major, LEFT)
        
        # self.play(GrowFromPoint(AOC_angleLabel_major, O), Write(AOC_x))
        
        # self.wait(1)
        
        # # ADC = half x   
        # ADC_angleLabel = AnnularSector(
        #         inner_radius=0, outer_radius=angleRadius,
        #         angle = Line(A, D).get_angle() - Line(C, D).get_angle(),
        #         start_angle= Line(D, C).get_angle(),
        #         fill_opacity = 0.75,
        #         fill_color = GREEN,
        #         arc_center = D_dot.get_center(),
        #         stroke_width=0.1
        #     )    
        # ADC_x = Tex(r"$\frac{1}{2}$x", color = GREEN).next_to(ADC_angleLabel, LEFT)
        
        # self.play(GrowFromPoint(ADC_angleLabel, D), Write(ADC_x))
        # self.wait(1)
        
        
        # # Angles at the centre are 2x
        # self.play(Indicate(AOC_angleLabel_major))
        # self.wait(1)
        # self.play(Indicate(ADC_angleLabel))
        # self.wait(1)
               
        
        # # AOC Minor
        
        # AOC_angleLabel_minor = AnnularSector(
        #         inner_radius=0, outer_radius=angleRadius,
        #         angle = Line(O, C).get_angle() - Line(O, A).get_angle(),
        #         start_angle= Line(O, A).get_angle(),
        #         fill_opacity = 0.75,
        #         fill_color = RED,
        #         arc_center = O_dot.get_center(),
        #         stroke_width=0.1
        #     )        
        
        # AOC_y = MathTex("y", color = RED).next_to(AOC_angleLabel_minor)
        
        # self.play(GrowFromPoint(AOC_angleLabel_minor, O), Write(AOC_y))
        
        # # ABC = half y
        # ABC_angleLabel = AnnularSector(
        #         inner_radius=0, outer_radius=angleRadius,
        #         angle = Line(B, C).get_angle() - Line(B, A).get_angle(),
        #         start_angle= Line(B, A).get_angle(),
        #         fill_opacity = 0.75,
        #         fill_color = RED,
        #         arc_center = B_dot.get_center(),
        #         stroke_width=0.1
        #     )
        # ABC_y =  Tex(r"$\frac{1}{2}$y", color = RED).next_to(ABC_angleLabel, RIGHT)
        
        # self.play(GrowFromPoint(ABC_angleLabel, B), Write(ABC_y))
        # self.wait(1) 
        
        # # x + y
        # centreAngles = VGroup(AOC_angleLabel_major, AOC_angleLabel_minor)
        # self.play(Indicate(centreAngles))
        # self.wait(1)    
        
        # # half x + half y
        # self.play(Indicate(ABC_angleLabel))
        # self.wait(1)
        # self.play(Indicate(ADC_angleLabel))
        # self.wait(1)
        
        # # Holds True for BAD and BCD
        # BO_line = DashedLine(B, O, color = GREY)
        # OD_line = DashedLine(O, D, color = GREY)
        # newLines = VGroup(BO_line, OD_line)
        
        # newAOC_angleLabel_major = AnnularSector(
        #         inner_radius=0, outer_radius=angleRadius,
        #         angle = Line(O, B).get_angle() - Line(O, D).get_angle(),
        #         start_angle= Line(O, D).get_angle(),
        #         fill_opacity = 0.75,
        #         fill_color = RED,
        #         arc_center = O_dot.get_center(),
        #         stroke_width=0.1
        #     )
        
        # newAOC_angleLabel_minor = AnnularSector(
        #         inner_radius=0, outer_radius=angleRadius,
        #         angle = 2*PI - (Line(O, B).get_angle() - Line(O, D).get_angle()),
        #         start_angle= Line(O, B).get_angle(),
        #         fill_opacity = 0.75,
        #         fill_color = GREEN,
        #         arc_center = O_dot.get_center(),
        #         stroke_width=0.1
        #     )
        
        
        # BAD_angleLabel = AnnularSector(
        #         inner_radius=0, outer_radius=angleRadius,
        #         angle = Line(A, B).get_angle() - Line(A, D).get_angle(),
        #         start_angle= Line(A, D).get_angle(),
        #         fill_opacity = 0.75,
        #         fill_color = RED,
        #         arc_center = A_dot.get_center(),
        #         stroke_width=0.1
        #     )
        # BCD_angleLabel = AnnularSector(
        #         inner_radius=0, outer_radius=angleRadius,
        #         angle = Line(C, D).get_angle() - Line(C, B).get_angle(),
        #         start_angle= Line(C, B).get_angle(),
        #         fill_opacity = 0.75,
        #         fill_color = GREEN,
        #         arc_center = C_dot.get_center(),
        #         stroke_width=0.1
        #     )
        
        
        
        # self.play(Uncreate(centreLines), Create(newLines), 
        #           ABC_angleLabel.animate.scale(0, about_point = B), ADC_angleLabel.animate.scale(0, about_point = D), 
        #           GrowFromPoint(BCD_angleLabel, C), GrowFromPoint(BAD_angleLabel, A), 
        #           Transform(AOC_angleLabel_minor, newAOC_angleLabel_major), Transform(AOC_angleLabel_major, newAOC_angleLabel_minor),
        #           AOC_x.animate.next_to(newAOC_angleLabel_minor, DOWN), AOC_y.animate.next_to(newAOC_angleLabel_major, UP),
        #           ADC_x.animate.next_to(BCD_angleLabel, DOWN), ABC_y.animate.next_to(BAD_angleLabel, UP))
        
        
        # self.wait(1)
        
        # # Reset
        # textUnwrite = VGroup(AOC_x, AOC_y, ADC_x, ABC_y, O_label)
        # self.remove(AOC_angleLabel_major, AOC_angleLabel_minor)
        
        # self.play(Unwrite(textUnwrite), Uncreate(newLines), Unwrite(shapeLabels),
        #           newAOC_angleLabel_major.animate.scale(0, about_point = O), newAOC_angleLabel_minor.animate.scale(0, about_point = O),
        #           BAD_angleLabel.animate.scale(0, about_point = A), BCD_angleLabel.animate.scale(0, about_point = C),
        #           Uncreate(shapeLines))        
        
        # self.wait(1)
        
        # # Text Animation
        # self.remove(circle)
               
        # AOC_xy = MathTex("x+y=360", color = GREY, substrings_to_isolate=["x", "y"])
        # AOC_xy.set_color_by_tex("x", GREEN)
        # AOC_xy.set_color_by_tex("y", RED)        
        
        # AOC_xy_2 = Tex(r"$\frac{1}{2}$x+$\frac{1}{2}$y=$\frac{360}{2}$", color = GREY, substrings_to_isolate=[r"$\frac{1}{2}$x", r"$\frac{1}{2}$y"])
        # AOC_xy_2.set_color_by_tex(r"$\frac{1}{2}$x", GREEN)
        # AOC_xy_2.set_color_by_tex(r"$\frac{1}{2}$y", RED)
        
        # AOC_xy_3 = Tex(r"$\frac{1}{2}$x+$\frac{1}{2}$y=180",color = GREY, substrings_to_isolate=[r"$\frac{1}{2}$x", r"$\frac{1}{2}$y"])
        # AOC_xy_3.set_color_by_tex(r"$\frac{1}{2}$x", GREEN)
        # AOC_xy_3.set_color_by_tex(r"$\frac{1}{2}$y", RED)
        
        
        
        
        # self.play(Write(AOC_xy))
        # self.play(TransformMatchingShapes(AOC_xy, AOC_xy_2))
        # self.play(TransformMatchingTex(AOC_xy_2, AOC_xy_3))
        
        
        self.wait(1)
        # # ABD and ACD are equal
        # angleRadius = 0.75
    
        # ABD_angleLabel = always_redraw(
        #     #lambda : Angle(AO_line, AB_line, radius=0.3, color = RED) #Good
        #     #lambda : Angle.from_three_points(O_dot.get_center(), A_dot.get_center(), B_dot.get_center(), radius = 0.3)
        #     lambda : AnnularSector(
        #         inner_radius=0, outer_radius=angleRadius,
        #         angle = Line(B, D).get_angle() - Line(B, A).get_angle(),
        #         start_angle= Line(B, A).get_angle(),
        #         fill_opacity = 0.75,
        #         fill_color = RED,
        #         arc_center = B_dot.get_center(),
        #         stroke_width=0.1
        #     )

        # )
        
        # ABD_x = always_redraw(lambda: Tex(r"$\frac{1}{2}$x", color = RED).move_to(ABD_angleLabel.point_from_proportion(0.5)).shift(0.75* (ABD_angleLabel.point_from_proportion(0.5) - B_dot.get_center())))
        
        # self.play(GrowFromPoint(ABD_angleLabel, B))
        # self.wait(1)
        
        # ACD_angleLabel = always_redraw(
        #     #lambda : Angle(AO_line, AB_line, radius=0.3, color = RED) #Good
        #     #lambda : Angle.from_three_points(O_dot.get_center(), A_dot.get_center(), B_dot.get_center(), radius = 0.3)
        #     lambda : AnnularSector(
        #         inner_radius=0, outer_radius=angleRadius,
        #         angle = Line(C, A).get_angle() - Line(C, D).get_angle(),
        #         start_angle= Line(C, D).get_angle(),
        #         fill_opacity = 0.75,
        #         fill_color = RED,
        #         arc_center = C_dot.get_center(),
        #         stroke_width=0.1
        #     )

        # )
        
        # ACD_x = always_redraw(lambda: Tex(r"$\frac{1}{2}$x", color = RED).move_to(ACD_angleLabel.point_from_proportion(0.5)).shift(0.75* (ACD_angleLabel.point_from_proportion(0.5) - C_dot.get_center())))
        
        # self.play(GrowFromPoint(ACD_angleLabel, C))        
        # self.wait(1)
        
        # # Draw AO and DO
        # AO_line = DashedLine(A, O, color = GREY)
        # DO_line = DashedLine(D, O, color = GREY)
        
        # self.play(Create(AO_line), Create(DO_line), Write(O_label))
        # self.wait(1)
        
        # # ABDO
        # ABDO_shape = VGroup(AB_line, BD_line, DO_line, AO_line, ABD_angleLabel)
        # self.play(Indicate(ABDO_shape))
        # self.wait(1) 
        
        # # ACDO
        # ACDO_shape = VGroup(AC_line, CD_line, DO_line, AO_line, ACD_angleLabel)
        # self.play(Indicate(ACDO_shape))
        # self.wait(1) 

        # # Label AOD as x
        # AOD_angleLabel = always_redraw(
        #     #lambda : Angle(AO_line, AB_line, radius=0.3, color = RED) #Good
        #     #lambda : Angle.from_three_points(O_dot.get_center(), A_dot.get_center(), B_dot.get_center(), radius = 0.3)
        #     lambda : AnnularSector(
        #         inner_radius=0, outer_radius=angleRadius +0.25,
        #         angle = Line(O, A).get_angle() - Line(O, D).get_angle(),
        #         start_angle= Line(O, D).get_angle(),
        #         fill_opacity = 0.75,
        #         fill_color = BLUE,
        #         arc_center = O_dot.get_center(),
        #         stroke_width=0.1
        #     )

        # )
        
        # AOD_x = always_redraw(lambda: Tex("x", color = BLUE).move_to(AOD_angleLabel.point_from_proportion(0.5)).shift(0.25* (AOD_angleLabel.point_from_proportion(0.5) - O_dot.get_center())))
        
        # self.play(GrowFromPoint(AOD_angleLabel, O), Write(AOD_x))
        # self.wait(1)
        
        # # Highlight AOD
        # self.play(Indicate(AOD_angleLabel))
        # self.wait(1)
        
        # # Highlight ABD and ACD
        # self.play(Indicate(ABD_angleLabel), Indicate(ACD_angleLabel))
        # self.wait(1)
        
        # # Label ABD and ACD
        # self.play(Write(ABD_x))
        # self.wait(1)
        # self.play(Write(ACD_x))
        # self.wait(1)
        
        # # Reset
        # textGroup = VGroup(ABD_x, ACD_x, AOD_x,  O_label)
        # self.play(Unwrite(textGroup), ABD_angleLabel.animate.scale(0, about_point = B), ACD_angleLabel.animate.scale(0,about_point = C), AOD_angleLabel.animate.scale(0, about_point =O), Uncreate(AO_line), Uncreate(DO_line))
        # self.remove(textGroup, ABD_angleLabel, ACD_angleLabel, AOD_angleLabel, AO_line, DO_line)
        # self.wait(1)