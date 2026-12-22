from manim import *

class CreateCircle(Scene):
    def construct(self):
        
        # VARIABLES
        dotRadius = 0
        circleRadius = 3
        
        GREY = "#4B4E53"
        
        circle = Circle(radius = circleRadius, stroke_width = 8, stroke_color = GREY)
        
        offset = 0.6
        A = circle.point_at_angle(PI + offset)
        B = circle.point_at_angle(PI-0.7*offset)
        C = circle.point_at_angle(PI/2-0.5*offset)
        D = circle.point_at_angle(-0.4*offset)
        O = circle.get_center()
        
        A_dot = always_redraw( lambda : Dot(A, dotRadius))
        B_dot = always_redraw( lambda : Dot(B, dotRadius))
        C_dot = always_redraw( lambda : Dot(C, dotRadius))
        D_dot = always_redraw( lambda : Dot(D, dotRadius))
        O_dot = always_redraw( lambda : Dot(O, dotRadius))
        
        AB_line = always_redraw(lambda: Line(A_dot.get_center(), B_dot.get_center(), color = GREY))
        BD_line = always_redraw(lambda: Line(B_dot.get_center(), D_dot.get_center(), color = GREY))
        AC_line = always_redraw(lambda: Line(A_dot.get_center(), C_dot.get_center(), color = GREY))
        CD_line = always_redraw(lambda: Line(C_dot.get_center(), D_dot.get_center(), color = GREY))
        shapeLines = VGroup(AB_line, BD_line, AC_line, CD_line)
        
        A_label = Text("A", color = GREY).next_to(A_dot, LEFT, buff = 0.2)
        B_label = always_redraw( lambda : Text("B", color = GREY).next_to(B_dot, LEFT, buff = 0.2))
        C_label = Text("C", color = GREY).next_to(C_dot, UP, buff = 0.2)
        D_label = Text("D", color = GREY).next_to(D_dot, RIGHT, buff = 0.2)
        O_label = Text("O", color = GREY).next_to(O_dot, DOWN, buff = 0.2)
        shapeLabels = VGroup(A_label, B_label, C_label, D_label)
        
        
        self.add(circle, shapeLines, shapeLabels)
        
        # ABD and ACD are equal
        angleRadius = 0.75
    
        ABD_angleLabel = always_redraw(
            #lambda : Angle(AO_line, AB_line, radius=0.3, color = RED) #Good
            #lambda : Angle.from_three_points(O_dot.get_center(), A_dot.get_center(), B_dot.get_center(), radius = 0.3)
            lambda : AnnularSector(
                inner_radius=0, outer_radius=angleRadius,
                angle = Line(B, D).get_angle() - Line(B, A).get_angle(),
                start_angle= Line(B, A).get_angle(),
                fill_opacity = 0.75,
                fill_color = RED,
                arc_center = B_dot.get_center(),
                stroke_width=0.1
            )

        )
        
        ABD_x = always_redraw(lambda: Tex(r"$\frac{1}{2}$x", color = RED).move_to(ABD_angleLabel.point_from_proportion(0.5)).shift(0.75* (ABD_angleLabel.point_from_proportion(0.5) - B_dot.get_center())))
        
        self.play(GrowFromPoint(ABD_angleLabel, B))
        self.wait(1)
        
        ACD_angleLabel = always_redraw(
            #lambda : Angle(AO_line, AB_line, radius=0.3, color = RED) #Good
            #lambda : Angle.from_three_points(O_dot.get_center(), A_dot.get_center(), B_dot.get_center(), radius = 0.3)
            lambda : AnnularSector(
                inner_radius=0, outer_radius=angleRadius,
                angle = Line(C, A).get_angle() - Line(C, D).get_angle(),
                start_angle= Line(C, D).get_angle(),
                fill_opacity = 0.75,
                fill_color = RED,
                arc_center = C_dot.get_center(),
                stroke_width=0.1
            )

        )
        
        ACD_x = always_redraw(lambda: Tex(r"$\frac{1}{2}$x", color = RED).move_to(ACD_angleLabel.point_from_proportion(0.5)).shift(0.75* (ACD_angleLabel.point_from_proportion(0.5) - C_dot.get_center())))
        
        self.play(GrowFromPoint(ACD_angleLabel, C))        
        self.wait(1)
        
        # Draw AO and DO
        AO_line = DashedLine(A, O, color = GREY)
        DO_line = DashedLine(D, O, color = GREY)
        
        self.play(Create(AO_line), Create(DO_line), Write(O_label))
        self.wait(1)
        
        # ABDO
        ABDO_shape = VGroup(AB_line, BD_line, DO_line, AO_line, ABD_angleLabel)
        self.play(Indicate(ABDO_shape))
        self.wait(1) 
        
        # ACDO
        ACDO_shape = VGroup(AC_line, CD_line, DO_line, AO_line, ACD_angleLabel)
        self.play(Indicate(ACDO_shape))
        self.wait(1) 

        # Label AOD as x
        AOD_angleLabel = always_redraw(
            #lambda : Angle(AO_line, AB_line, radius=0.3, color = RED) #Good
            #lambda : Angle.from_three_points(O_dot.get_center(), A_dot.get_center(), B_dot.get_center(), radius = 0.3)
            lambda : AnnularSector(
                inner_radius=0, outer_radius=angleRadius +0.25,
                angle = Line(O, A).get_angle() - Line(O, D).get_angle(),
                start_angle= Line(O, D).get_angle(),
                fill_opacity = 0.75,
                fill_color = BLUE,
                arc_center = O_dot.get_center(),
                stroke_width=0.1
            )

        )
        
        AOD_x = always_redraw(lambda: Tex("x", color = BLUE).move_to(AOD_angleLabel.point_from_proportion(0.5)).shift(0.25* (AOD_angleLabel.point_from_proportion(0.5) - O_dot.get_center())))
        
        self.play(GrowFromPoint(AOD_angleLabel, O), Write(AOD_x))
        self.wait(1)
        
        # Highlight AOD
        self.play(Indicate(AOD_angleLabel))
        self.wait(1)
        
        # Highlight ABD and ACD
        self.play(Indicate(ABD_angleLabel), Indicate(ACD_angleLabel))
        self.wait(1)
        
        # Label ABD and ACD
        self.play(Write(ABD_x))
        self.wait(1)
        self.play(Write(ACD_x))
        self.wait(1)
        
        # Reset
        textGroup = VGroup(ABD_x, ACD_x, AOD_x,  O_label)
        self.play(Unwrite(textGroup), ABD_angleLabel.animate.scale(0, about_point = B), ACD_angleLabel.animate.scale(0,about_point = C), AOD_angleLabel.animate.scale(0, about_point =O), Uncreate(AO_line), Uncreate(DO_line))
        self.remove(textGroup, ABD_angleLabel, ACD_angleLabel, AOD_angleLabel, AO_line, DO_line)
        self.wait(1)
        
        # AO_line = always_redraw(lambda: Line(A_dot.get_center(), O_dot.get_center(), color = GREY))
        # AO_line_midpoint = AO_line.get_center()
        # AO_line_midpoint_line = AO_line.copy().rotate(PI/2, about_point=AO_line_midpoint).scale(0.15).set_stroke(width = AO_line.get_stroke_width())
        
        # BO_line = always_redraw(lambda: DashedLine(B_dot.get_center(), O_dot.get_center(), color = GREY))
        # BO_line_midpoint = BO_line.get_center()
        # BO_line_midpoint_line = always_redraw(
        #     lambda: Line(B_dot.get_center(), O_dot.get_center(), color = GREY)
        #         .rotate(PI/2, about_point=(B_dot.get_center() + O_dot.get_center())/2.0)
        #         .scale(0.15)
        #         .set_stroke(width=BO_line.get_stroke_width())
        # )
        
        
        # CO_line = always_redraw(lambda: Line(C_dot.get_center(), O_dot.get_center(), color = GREY))
        # CO_line_midpoint = CO_line.get_center()
        # CO_line_midpoint_line = CO_line.copy().rotate(PI/2, about_point=CO_line_midpoint).scale(0.15).set_stroke(width = CO_line.get_stroke_width())
        
        
        
        # radius_Label = Text("r", color = GREY).next_to(BO_line_midpoint, LEFT)
        
        # leftTriange = always_redraw(
        #     lambda : Polygon(
        #         A_dot.get_center(), 
        #         B_dot.get_center(),
        #         O_dot.get_center(), 
        #         stroke_width = 0,
        #         fill_color = RED,
        #         fill_opacity = 0.75
        #     )
        # )
        
        # rightTriange = always_redraw(
        #     lambda: Polygon(
        #         C_dot.get_center(),
        #         B_dot.get_center(),
        #         O_dot.get_center(), 
        #         stroke_width = 0,
        #         fill_color = GREEN,
        #         fill_opacity = 0.75
        #     )
        # )
        
        # angleRadius = 0.75
        
        # BAO_angleLabel = always_redraw(
        #     #lambda : Angle(AO_line, AB_line, radius=0.3, color = RED) #Good
        #     #lambda : Angle.from_three_points(O_dot.get_center(), A_dot.get_center(), B_dot.get_center(), radius = 0.3)
        #     lambda : AnnularSector(
        #         inner_radius=0, outer_radius=angleRadius,
        #         angle = Line(A_dot.get_center(), B_dot.get_center()).get_angle() - Line(A_dot.get_center(), O_dot.get_center()).get_angle(),
        #         start_angle=Line(A_dot.get_center(), O_dot.get_center()).get_angle(),
        #         fill_opacity = 0.75,
        #         fill_color = RED,
        #         arc_center = A_dot.get_center(),
        #         stroke_width=0.1
        #     )

        # )
        
        # BAO_x = always_redraw(lambda: MathTex("x", color = RED).move_to(BAO_angleLabel.point_from_proportion(0.5)).shift(0.5* (BAO_angleLabel.point_from_proportion(0.5) - A_dot.get_center())))
    
        # ABO_angleLabel = always_redraw(
        #     lambda : AnnularSector(
        #         inner_radius=0, outer_radius=angleRadius,
        #         angle = Line(B_dot.get_center(), A_dot.get_center()).get_angle() - Line(B_dot.get_center(), O_dot.get_center()).get_angle(),
        #         start_angle=Line(B_dot.get_center(), O_dot.get_center()).get_angle(),
        #         fill_opacity = 0.75,
        #         fill_color = RED,
        #         arc_center = B_dot.get_center(),
        #         stroke_width=0.1
        #     )

        # )
        
        # ABO_x = always_redraw(lambda: MathTex("x", color = RED).move_to(ABO_angleLabel.point_from_proportion(0.5)).shift(0.5 * (ABO_angleLabel.point_from_proportion(0.5) - B_dot.get_center())))
        
            
        # AOB_angleLabel = always_redraw(
        #     lambda : AnnularSector(
        #         inner_radius=0, outer_radius=angleRadius,
        #         angle = 2*PI - abs(Line(O_dot.get_center(), A_dot.get_center()).get_angle()) - abs(Line(O_dot.get_center(), B_dot.get_center()).get_angle()),
        #         start_angle=Line(O_dot.get_center(), B_dot.get_center()).get_angle(),
        #         fill_opacity = 0.75,
        #         fill_color = RED,
        #         arc_center = O_dot.get_center(),
        #         stroke_width=0.1
        #     )

        # )
        
        # AOB_x = always_redraw(lambda: MathTex("180-2x", color = RED).move_to(AOB_angleLabel.point_from_proportion(0.5)).shift(1.3 * (AOB_angleLabel.point_from_proportion(0.4) - O_dot.get_center())))
        
        
        # OBC_angleLabel = always_redraw(
        #     lambda : AnnularSector(
        #         inner_radius=0, outer_radius=angleRadius,
        #         angle = Line(B_dot.get_center(), O_dot.get_center()).get_angle() - Line(B_dot.get_center(), C_dot.get_center()).get_angle(),
        #         start_angle=Line(B_dot.get_center(), C_dot.get_center()).get_angle(),
        #         fill_opacity = 0.75,
        #         fill_color = GREEN,
        #         arc_center = B_dot.get_center(),
        #         stroke_width=0.1
        #     )
        # )
        
        # OBC_y = always_redraw(lambda: MathTex("y", color = GREEN).move_to(OBC_angleLabel.point_from_proportion(0.5)).shift(0.5 * (OBC_angleLabel.point_from_proportion(0.5) - B_dot.get_center())))
        
        
        # BCO_angleLabel = always_redraw(
        #     lambda : AnnularSector(
        #         inner_radius=0, outer_radius=angleRadius,
        #         angle = Line(C_dot.get_center(), O_dot.get_center()).get_angle() - Line(C_dot.get_center(), B_dot.get_center()).get_angle(),
        #         start_angle=Line(C_dot.get_center(), B_dot.get_center()).get_angle(),
        #         fill_opacity = 0.75,
        #         fill_color = GREEN,
        #         arc_center = C_dot.get_center(),
        #         stroke_width=0.1
        #     )
        # )
        
        # BCO_y = always_redraw(lambda: MathTex("y", color = GREEN).move_to(BCO_angleLabel.point_from_proportion(0.5)).shift(0.5 * (BCO_angleLabel.point_from_proportion(0.5) - C_dot.get_center())))
        
        
        # BOC_angleLabel = always_redraw(
        #     lambda : AnnularSector(
        #         inner_radius=0, outer_radius=angleRadius,
        #         angle = Line(O_dot.get_center(), B_dot.get_center()).get_angle() - Line(O_dot.get_center(), C_dot.get_center()).get_angle(),
        #         start_angle=Line(O_dot.get_center(), C_dot.get_center()).get_angle(),
        #         fill_opacity = 0.75,
        #         fill_color = GREEN,
        #         arc_center = O_dot.get_center(),
        #         stroke_width=0.1
        #     )
        # )
        
        # BOC_y = always_redraw(lambda: MathTex("180-2y", color = GREEN).move_to(BOC_angleLabel.point_from_proportion(0.5)).shift(1.3 * (BOC_angleLabel.point_from_proportion(0.6) - O_dot.get_center())))
        
        # AOC_angleLabel = always_redraw(
        #     lambda : AnnularSector(
        #         inner_radius=0, outer_radius=1,
        #         angle = Line(O_dot.get_center(), A_dot.get_center()).get_angle() - Line(O_dot.get_center(), C_dot.get_center()).get_angle(),
        #         start_angle=Line(O_dot.get_center(), C_dot.get_center()).get_angle(),
        #         fill_opacity = 0.75,
        #         fill_color = BLUE,
        #         arc_center = O_dot.get_center(),
        #         stroke_width=0.1
        #     )
        # )
        
        # AOC_y = always_redraw(lambda: MathTex("2x+2y", color = BLUE).move_to(AOC_angleLabel.point_from_proportion(0.5)).shift(0.5* (AOC_angleLabel.point_from_proportion(0.5) - O_dot.get_center())))
        
        # AOC_2y = always_redraw(lambda: MathTex("2(x+y)", color = BLUE).move_to(AOC_angleLabel.point_from_proportion(0.5)).shift(0.5* (AOC_angleLabel.point_from_proportion(0.5) - O_dot.get_center())))
         
        
        # plus_text = MathTex("+", color = BLUE, font_size = 32).next_to(ABO_x, RIGHT, buff=0.04)              
        
        # addTo180_text1 = MathTex("missingAngle + y + y = 180", color = GREEN)
        # addTo180_text2 = MathTex("missingAngle = 180 - 2y", color = GREEN)
        
        # addTo360_text1 = MathTex("angleAtCentre +(180-2x) + (180-2y) = 360", color = BLUE)
        # addTo360_text2 = MathTex("angleAtCentre = 360 -(180-2x) -(180-2y)", color = BLUE)
        # addTo360_text3 = MathTex("angleAtCentre = 360 -180+2x -180+2y", color = BLUE)
        # addTo360_text4 = MathTex("angleAtCentre = 2x + 2y", color = BLUE)
        
        
        
        
        # # self.play(Write(addTo180_text1), run_time = 1.5)
        # # self.play(TransformMatchingShapes(addTo180_text1, addTo180_text2), run_time = 1.5)
        # # self.play(Unwrite(addTo180_text2))
        
        # # self.play(Write(addTo360_text1))
        # # self.play(TransformMatchingShapes(addTo360_text1, addTo360_text2))
        # # self.play(TransformMatchingShapes(addTo360_text2, addTo360_text3))
        # # self.play(TransformMatchingShapes(addTo360_text3, addTo360_text4))
        # # self.play(Unwrite(addTo360_text4))
        
        
        # def movePoint(startAngle, targetAngle, radius, clockwise):
        #     if clockwise:
        #         if targetAngle > startAngle:
        #             targetAngle -=2*PI
        #             arc = Arc(radius = radius, start_angle=startAngle, angle = targetAngle - startAngle)
        #         else:
        #             arc = Arc(radius = radius, start_angle=startAngle, angle = targetAngle - startAngle)
        #     else:
        #         if targetAngle < startAngle:
        #             targetAngle += 2*PI
        #             arc = Arc(radius = radius, start_angle=startAngle, angle = targetAngle - startAngle)
        #         else:
        #             arc = Arc(radius = radius, start_angle=startAngle, angle = targetAngle - startAngle)
        #     return arc
                    
        # lines = VGroup( AB_line, BC_line, AO_line, CO_line, AO_line_midpoint_line, CO_line_midpoint_line)
        # A_group = VGroup(A_dot, A_label)
        # B_group = VGroup(B_dot, B_label)
        # C_group = VGroup(C_dot, C_label)
        # O_group = VGroup(O_dot, O_label)
        # baseAngles = VGroup(BAO_angleLabel, ABO_angleLabel, OBC_angleLabel, BCO_angleLabel)
        # leftTriangleBaseLabels = VGroup(BAO_x, ABO_x)
        # rightTriangeBaseLabels = VGroup(BCO_y, OBC_y)
        # remainingBaseAngles = VGroup(AOB_x ,BOC_y)        

        # B_group_expanded = VGroup(B_dot, B_label, OBC_y, OBC_angleLabel, ABO_x, ABO_angleLabel)
        
        # # ## Draw this line
        # # self.add(lines, circle, A_group, B_group, C_group, O_group)
        # # self.play(Create(BO_line))  
        # # self.wait(1)
        
        # # ## Equal to the radius
        # # # self.add(lines, circle, A_group, B_group, C_group, O_group, BO_line)
        # # self.play(Write(radius_Label))
        # # self.play(ReplacementTransform(radius_Label, BO_line_midpoint_line))
        # # self.wait(1)
        
        # # ## Makes Two Isoscles Triangles
        # # self.add(lines, circle, A_group, B_group, C_group, O_group, BO_line, BO_line_midpoint_line)
        # # # self.play(FadeIn(leftTriange, rightTriange))
        # # self.play(GrowFromEdge(leftTriange, A_dot.get_center()), GrowFromEdge(rightTriange, C_dot.get_center()))
        # # self.wait(1)
        # # self.play(leftTriange.animate.scale(0, about_point=B_dot.get_center()), rightTriange.animate.scale(0, about_point=B_dot.get_center()))
        # # self.remove(leftTriange, rightTriange)
        # # self.wait(1)
        
        
        # # ## Label the Base Angles
        # # # self.add(lines, circle, A_group, B_group, C_group, O_group, BO_line, BO_line_midpoint_line, leftTriange, rightTriange)
        # # # self.play(FadeOut(leftTriange, rightTriange), FadeIn(baseAngles), Write(leftTriangleBaseLabels), Write(rightTriangeBaseLabels))
        # # self.play(GrowFromEdge(ABO_angleLabel, B_dot.get_center()), GrowFromPoint(BAO_angleLabel, A_dot.get_center()),Write(leftTriangleBaseLabels))
        # # self.play(GrowFromPoint(OBC_angleLabel, B_dot.get_center()), GrowFromEdge(BCO_angleLabel, C_dot.get_center()), Write(rightTriangeBaseLabels))
        # # self.wait(1)
        # # self.play(Circumscribe(B_group_expanded, color=YELLOW, shape=Circle, fade_out=True, run_time = 3))
        # # self.wait(0.5)
        # # self.play(MoveAlongPath(B_dot, movePoint(PI/2, PI/3, circleRadius, True), B_label), run_time = 1)
        # # self.play(MoveAlongPath(B_dot, movePoint(PI/3, 4*PI/6, circleRadius, False), B_label), run_time = 2)
        # # self.play(MoveAlongPath(B_dot, movePoint(4*PI/6, PI/2, circleRadius, True), B_label), run_time = 1)
        # # self.wait(1)
        
        # # ## Find the Remaining Angle in the triangles
        # # # self.add(lines, circle, A_group, B_group, C_group, O_group, BO_line, BO_line_midpoint_line, baseAngles, leftTriangleBaseLabels, rightTriangeBaseLabels)
        # # self.play(GrowFromPoint(AOB_angleLabel, O_dot.get_center()), GrowFromPoint(BOC_angleLabel, O_dot.get_center()), Write(remainingBaseAngles))
        # # self.wait(1)
        
        # # # Find Angle at the Centre
        # # # self.add(lines, circle, A_group, B_group, C_group, O_group, BO_line, BO_line_midpoint_line, baseAngles, leftTriangleBaseLabels, rightTriangeBaseLabels, remainingBaseAngles, AOB_angleLabel, BOC_angleLabel)
        # # self.play(GrowFromPoint(AOC_angleLabel, O_dot.get_center()), Write(AOC_y))
        # # self.wait(1)
        
        # # ## This shows that the angle at the center is always twice the angle at the circumferance
        # # # self.add(lines, circle, A_group, B_group, C_group, O_group, BO_line, BO_line_midpoint_line, baseAngles, leftTriangleBaseLabels, rightTriangeBaseLabels, remainingBaseAngles, AOB_angleLabel, BOC_angleLabel, AOC_angleLabel, AOC_y)
        # # self.play(TransformMatchingShapes(AOC_y, AOC_2y))
        # # self.play(FadeOut(BO_line, BO_line_midpoint_line, remainingBaseAngles, AOB_angleLabel, BOC_angleLabel, BAO_angleLabel, BAO_x, BCO_angleLabel, BCO_y), Write(plus_text))
        # # self.wait(1)
        # # ## Why?
        # # # self.add(lines, circle, A_group, B_group, C_group, O_group, ABO_angleLabel, OBC_angleLabel, ABO_x, OBC_y, AOC_angleLabel, AOC_2y, plus_text)
        # # self.play(FadeOut(ABO_angleLabel, OBC_angleLabel, ABO_x, OBC_y, AOC_angleLabel, AOC_2y, plus_text))
        
        # # Just moving
        # self.add(lines, circle, A_group, B_group, C_group, O_group, BO_line, BO_line_midpoint_line, baseAngles, rightTriangeBaseLabels, leftTriangleBaseLabels)
        # self.play(MoveAlongPath(B_dot, movePoint(PI/2, PI/3, circleRadius, True), B_label), run_time = 2)
        # self.play(MoveAlongPath(B_dot, movePoint(PI/3, 4*PI/6, circleRadius, False), B_label), run_time = 4)
        # self.play(MoveAlongPath(B_dot, movePoint(4*PI/6, PI/2, circleRadius, True), B_label), run_time = 2)
        # self.wait(1)
