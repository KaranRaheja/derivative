from manim import *

class CreateCircle(Scene):
    def construct(self):
        
        # VARIABLES
        dotRadius = 0
        circleRadius = 3
        
        GREY = "#4B4E53"
        
        circle = Circle(radius = circleRadius, stroke_width = 8, stroke_color = GREY)
        topHalf = Arc(circleRadius, -0.007, PI+ 0.007, stroke_width = 8, stroke_color = GREY)
        bottomHalf_arc = Arc(circleRadius, PI, 2*PI, stroke_width = 8, stroke_color = GREY)
        bottomHalf = DashedVMobject(bottomHalf_arc, 40, 0.5)
         
        offset = 0.6 # original placement
        # offset = 0 # triangle placement
        
        A = circle.point_at_angle(PI + offset)
        B = circle.point_at_angle(PI / 2)
        C = circle.point_at_angle(-offset)
        O = circle.get_center()
        
                
        A_dot = always_redraw( lambda : Dot(A, dotRadius))
        B_dot = always_redraw( lambda : Dot(B, dotRadius))
        C_dot = always_redraw( lambda : Dot(C, dotRadius))
        O_dot = always_redraw( lambda : Dot(O, dotRadius))
        
        AB_line = always_redraw(lambda: Line(A_dot.get_center(), B_dot.get_center(), color = GREY))
        BC_line = always_redraw(lambda: Line(B_dot.get_center(), C_dot.get_center(), color = GREY))
        
        AO_line = always_redraw(lambda: Line(A_dot.get_center(), O_dot.get_center(), color = GREY))
        AO_line_midpoint = AO_line.get_center()
        AO_line_midpoint_line = AO_line.copy().rotate(PI/2, about_point=AO_line_midpoint).scale(0.15).set_stroke(width = AO_line.get_stroke_width())
        
        BO_line = always_redraw(lambda: DashedLine(B_dot.get_center(), O_dot.get_center(), color = GREY))
        BO_line_midpoint = BO_line.get_center()
        BO_line_midpoint_line = always_redraw(
            lambda: Line(B_dot.get_center(), O_dot.get_center(), color = GREY)
                .rotate(PI/2, about_point=(B_dot.get_center() + O_dot.get_center())/2.0)
                .scale(0.15)
                .set_stroke(width=BO_line.get_stroke_width())
        )
        
        
        CO_line = always_redraw(lambda: Line(C_dot.get_center(), O_dot.get_center(), color = GREY))
        CO_line_midpoint = CO_line.get_center()
        CO_line_midpoint_line = CO_line.copy().rotate(PI/2, about_point=CO_line_midpoint).scale(0.15).set_stroke(width = CO_line.get_stroke_width())
        
        A_label = always_redraw( lambda :Text("A", color = GREY).next_to(A_dot, LEFT))
        B_label = always_redraw( lambda : Text("B", color = GREY).next_to(B_dot, UP))
        C_label = always_redraw( lambda :Text("C", color = GREY).next_to(C_dot, RIGHT))
        O_label = Text("O", color = GREY).next_to(O_dot, DOWN)
        
        radius_Label = Text("r", color = GREY).next_to(BO_line_midpoint, LEFT)
        
        leftTriange = always_redraw(
            lambda : Polygon(
                A_dot.get_center(), 
                B_dot.get_center(),
                O_dot.get_center(), 
                stroke_width = 0,
                fill_color = RED,
                fill_opacity = 0.75
            )
        )
        
        rightTriange = always_redraw(
            lambda: Polygon(
                C_dot.get_center(),
                B_dot.get_center(),
                O_dot.get_center(), 
                stroke_width = 0,
                fill_color = GREEN,
                fill_opacity = 0.75
            )
        )
        
        angleRadius = 0.75
        
        BAO_angleLabel = always_redraw(
            #lambda : Angle(AO_line, AB_line, radius=0.3, color = RED) #Good
            #lambda : Angle.from_three_points(O_dot.get_center(), A_dot.get_center(), B_dot.get_center(), radius = 0.3)
            lambda : AnnularSector(
                inner_radius=0, outer_radius=angleRadius,
                angle = Line(A_dot.get_center(), B_dot.get_center()).get_angle() - Line(A_dot.get_center(), O_dot.get_center()).get_angle(),
                start_angle=Line(A_dot.get_center(), O_dot.get_center()).get_angle(),
                fill_opacity = 0.75,
                fill_color = RED,
                arc_center = A_dot.get_center(),
                stroke_width=0.1
            )

        )
        
        BAO_x = always_redraw(lambda: MathTex("x", color = RED).move_to(BAO_angleLabel.point_from_proportion(0.5)).shift(0.5* (BAO_angleLabel.point_from_proportion(0.5) - A_dot.get_center())))
    
        ABO_angleLabel = always_redraw(
            lambda : AnnularSector(
                inner_radius=0, outer_radius=angleRadius,
                angle = Line(B_dot.get_center(), A_dot.get_center()).get_angle() - Line(B_dot.get_center(), O_dot.get_center()).get_angle(),
                start_angle=Line(B_dot.get_center(), O_dot.get_center()).get_angle(),
                fill_opacity = 0.75,
                fill_color = RED,
                arc_center = B_dot.get_center(),
                stroke_width=0.1
            )

        )
        
        ABO_x = always_redraw(lambda: MathTex("x", color = RED).move_to(ABO_angleLabel.point_from_proportion(0.5)).shift(0.5 * (ABO_angleLabel.point_from_proportion(0.5) - B_dot.get_center())))
        
            
        AOB_angleLabel = always_redraw(
            lambda : AnnularSector(
                inner_radius=0, outer_radius=angleRadius,
                angle = 2*PI - abs(Line(O_dot.get_center(), A_dot.get_center()).get_angle()) - abs(Line(O_dot.get_center(), B_dot.get_center()).get_angle()),
                start_angle=Line(O_dot.get_center(), B_dot.get_center()).get_angle(),
                fill_opacity = 0.75,
                fill_color = RED,
                arc_center = O_dot.get_center(),
                stroke_width=0.1
            )

        )
        
        AOB_x = always_redraw(lambda: MathTex("180-2x", color = RED).move_to(AOB_angleLabel.point_from_proportion(0.5)).shift(1.3 * (AOB_angleLabel.point_from_proportion(0.4) - O_dot.get_center())))
        
        
        OBC_angleLabel = always_redraw(
            lambda : AnnularSector(
                inner_radius=0, outer_radius=angleRadius,
                angle = Line(B_dot.get_center(), O_dot.get_center()).get_angle() - Line(B_dot.get_center(), C_dot.get_center()).get_angle(),
                start_angle=Line(B_dot.get_center(), C_dot.get_center()).get_angle(),
                fill_opacity = 0.75,
                fill_color = GREEN,
                arc_center = B_dot.get_center(),
                stroke_width=0.1
            )
        )
        
        OBC_y = always_redraw(lambda: MathTex("y", color = GREEN).move_to(OBC_angleLabel.point_from_proportion(0.5)).shift(0.5 * (OBC_angleLabel.point_from_proportion(0.5) - B_dot.get_center())))
        
        
        BCO_angleLabel = always_redraw(
            lambda : AnnularSector(
                inner_radius=0, outer_radius=angleRadius,
                angle = Line(C_dot.get_center(), O_dot.get_center()).get_angle() - Line(C_dot.get_center(), B_dot.get_center()).get_angle(),
                start_angle=Line(C_dot.get_center(), B_dot.get_center()).get_angle(),
                fill_opacity = 0.75,
                fill_color = GREEN,
                arc_center = C_dot.get_center(),
                stroke_width=0.1
            )
        )
        
        BCO_y = always_redraw(lambda: MathTex("y", color = GREEN).move_to(BCO_angleLabel.point_from_proportion(0.5)).shift(0.5 * (BCO_angleLabel.point_from_proportion(0.5) - C_dot.get_center())))
        
        
        BOC_angleLabel = always_redraw(
            lambda : AnnularSector(
                inner_radius=0, outer_radius=angleRadius,
                angle = Line(O_dot.get_center(), B_dot.get_center()).get_angle() - Line(O_dot.get_center(), C_dot.get_center()).get_angle(),
                start_angle=Line(O_dot.get_center(), C_dot.get_center()).get_angle(),
                fill_opacity = 0.75,
                fill_color = GREEN,
                arc_center = O_dot.get_center(),
                stroke_width=0.1
            )
        )
        
        BOC_y = always_redraw(lambda: MathTex("180-2y", color = GREEN).move_to(BOC_angleLabel.point_from_proportion(0.5)).shift(1.3 * (BOC_angleLabel.point_from_proportion(0.6) - O_dot.get_center())))
        
        AOC_angleLabel = always_redraw(
            lambda : AnnularSector(
                inner_radius=0, outer_radius=1,
                angle = Line(O_dot.get_center(), A_dot.get_center()).get_angle() - Line(O_dot.get_center(), C_dot.get_center()).get_angle(),
                start_angle=Line(O_dot.get_center(), C_dot.get_center()).get_angle(),
                fill_opacity = 0.75,
                fill_color = BLUE,
                arc_center = O_dot.get_center(),
                stroke_width=0.1
            )
        )
        
        AOC_y = always_redraw(lambda: MathTex("2x+2y", color = BLUE).move_to(AOC_angleLabel.point_from_proportion(0.5)).shift(0.5* (AOC_angleLabel.point_from_proportion(0.5) - O_dot.get_center())))
        
        AOC_2y = always_redraw(lambda: MathTex("2(x+y)", color = BLUE).move_to(AOC_angleLabel.point_from_proportion(0.5)).shift(0.5* (AOC_angleLabel.point_from_proportion(0.5) - O_dot.get_center())))
         
        
        plus_text = MathTex("+", color = BLUE, font_size = 32).next_to(ABO_x, RIGHT, buff=0.04)              
        
        addTo180_text1 = MathTex("missingAngle + y + y = 180", color = GREEN)
        addTo180_text2 = MathTex("missingAngle = 180 - 2y", color = GREEN)
        
        addTo360_text1 = MathTex("angleAtCentre +(180-2x) + (180-2y) = 360", color = BLUE)
        addTo360_text2 = MathTex("angleAtCentre = 360 -(180-2x) -(180-2y)", color = BLUE)
        addTo360_text3 = MathTex("angleAtCentre = 360 -180+2x -180+2y", color = BLUE)
        addTo360_text4 = MathTex("angleAtCentre = 2x + 2y", color = BLUE)
        
        
        
        
        # self.play(Write(addTo180_text1), run_time = 1.5)
        # self.play(TransformMatchingShapes(addTo180_text1, addTo180_text2), run_time = 1.5)
        # self.play(Unwrite(addTo180_text2))
        
        # self.play(Write(addTo360_text1))
        # self.play(TransformMatchingShapes(addTo360_text1, addTo360_text2))
        # self.play(TransformMatchingShapes(addTo360_text2, addTo360_text3))
        # self.play(TransformMatchingShapes(addTo360_text3, addTo360_text4))
        # self.play(Unwrite(addTo360_text4))
        
        
        def movePoint(startAngle, targetAngle, radius, clockwise):
            if clockwise:
                if targetAngle > startAngle:
                    targetAngle -=2*PI
                    arc = Arc(radius = radius, start_angle=startAngle, angle = targetAngle - startAngle)
                else:
                    arc = Arc(radius = radius, start_angle=startAngle, angle = targetAngle - startAngle)
            else:
                if targetAngle < startAngle:
                    targetAngle += 2*PI
                    arc = Arc(radius = radius, start_angle=startAngle, angle = targetAngle - startAngle)
                else:
                    arc = Arc(radius = radius, start_angle=startAngle, angle = targetAngle - startAngle)
            return arc
                    
        lines = VGroup( AB_line, BC_line, AO_line, CO_line, AO_line_midpoint_line, CO_line_midpoint_line)
        A_group = VGroup(A_dot, A_label)
        B_group = VGroup(B_dot, B_label)
        C_group = VGroup(C_dot, C_label)
        O_group = VGroup(O_dot, O_label)
        baseAngles = VGroup(BAO_angleLabel, ABO_angleLabel, OBC_angleLabel, BCO_angleLabel)
        leftTriangleBaseLabels = VGroup(BAO_x, ABO_x)
        rightTriangeBaseLabels = VGroup(BCO_y, OBC_y)
        remainingBaseAngles = VGroup(AOB_x ,BOC_y)        

        B_group_expanded = VGroup(B_dot, B_label, OBC_y, OBC_angleLabel, ABO_x, ABO_angleLabel)
        
        # ## Draw this line
        # self.add(lines, circle, A_group, B_group, C_group, O_group)
        # self.play(Create(BO_line))  
        # self.wait(1)
        
        # ## Equal to the radius
        # # self.add(lines, circle, A_group, B_group, C_group, O_group, BO_line)
        # self.play(Write(radius_Label))
        # self.play(ReplacementTransform(radius_Label, BO_line_midpoint_line))
        # self.wait(1)
        
        # ## Makes Two Isoscles Triangles
        # self.add(lines, circle, A_group, B_group, C_group, O_group, BO_line, BO_line_midpoint_line)
        # # self.play(FadeIn(leftTriange, rightTriange))
        # self.play(GrowFromEdge(leftTriange, A_dot.get_center()), GrowFromEdge(rightTriange, C_dot.get_center()))
        # self.wait(1)
        # self.play(leftTriange.animate.scale(0, about_point=B_dot.get_center()), rightTriange.animate.scale(0, about_point=B_dot.get_center()))
        # self.remove(leftTriange, rightTriange)
        # self.wait(1)
        
        
        # ## Label the Base Angles
        # # self.add(lines, circle, A_group, B_group, C_group, O_group, BO_line, BO_line_midpoint_line, leftTriange, rightTriange)
        # # self.play(FadeOut(leftTriange, rightTriange), FadeIn(baseAngles), Write(leftTriangleBaseLabels), Write(rightTriangeBaseLabels))
        # self.play(GrowFromEdge(ABO_angleLabel, B_dot.get_center()), GrowFromPoint(BAO_angleLabel, A_dot.get_center()),Write(leftTriangleBaseLabels))
        # self.play(GrowFromPoint(OBC_angleLabel, B_dot.get_center()), GrowFromEdge(BCO_angleLabel, C_dot.get_center()), Write(rightTriangeBaseLabels))
        # self.wait(1)
        # self.play(Circumscribe(B_group_expanded, color=YELLOW, shape=Circle, fade_out=True, run_time = 3))
        # self.wait(0.5)
        # self.play(MoveAlongPath(B_dot, movePoint(PI/2, PI/3, circleRadius, True), B_label), run_time = 1)
        # self.play(MoveAlongPath(B_dot, movePoint(PI/3, 4*PI/6, circleRadius, False), B_label), run_time = 2)
        # self.play(MoveAlongPath(B_dot, movePoint(4*PI/6, PI/2, circleRadius, True), B_label), run_time = 1)
        # self.wait(1)
        
        # ## Find the Remaining Angle in the triangles
        # # self.add(lines, circle, A_group, B_group, C_group, O_group, BO_line, BO_line_midpoint_line, baseAngles, leftTriangleBaseLabels, rightTriangeBaseLabels)
        # self.play(GrowFromPoint(AOB_angleLabel, O_dot.get_center()), GrowFromPoint(BOC_angleLabel, O_dot.get_center()), Write(remainingBaseAngles))
        # self.wait(1)
        
        # # Find Angle at the Centre
        # # self.add(lines, circle, A_group, B_group, C_group, O_group, BO_line, BO_line_midpoint_line, baseAngles, leftTriangleBaseLabels, rightTriangeBaseLabels, remainingBaseAngles, AOB_angleLabel, BOC_angleLabel)
        # self.play(GrowFromPoint(AOC_angleLabel, O_dot.get_center()), Write(AOC_y))
        # self.wait(1)
        
        # ## This shows that the angle at the center is always twice the angle at the circumferance
        # # self.add(lines, circle, A_group, B_group, C_group, O_group, BO_line, BO_line_midpoint_line, baseAngles, leftTriangleBaseLabels, rightTriangeBaseLabels, remainingBaseAngles, AOB_angleLabel, BOC_angleLabel, AOC_angleLabel, AOC_y)
        # self.play(TransformMatchingShapes(AOC_y, AOC_2y))
        # self.play(FadeOut(BO_line, BO_line_midpoint_line, remainingBaseAngles, AOB_angleLabel, BOC_angleLabel, BAO_angleLabel, BAO_x, BCO_angleLabel, BCO_y), Write(plus_text))
        # self.wait(1)
        # ## Why?
        # # self.add(lines, circle, A_group, B_group, C_group, O_group, ABO_angleLabel, OBC_angleLabel, ABO_x, OBC_y, AOC_angleLabel, AOC_2y, plus_text)
        # self.play(FadeOut(ABO_angleLabel, OBC_angleLabel, ABO_x, OBC_y, AOC_angleLabel, AOC_2y, plus_text))
        
        # # Just moving
        # self.add(lines, circle, A_group, B_group, C_group, O_group, BO_line, BO_line_midpoint_line, baseAngles, rightTriangeBaseLabels, leftTriangleBaseLabels)
        # self.play(MoveAlongPath(B_dot, movePoint(PI/2, PI/3, circleRadius, True), B_label), run_time = 2)
        # self.play(MoveAlongPath(B_dot, movePoint(PI/3, 4*PI/6, circleRadius, False), B_label), run_time = 4)
        # self.play(MoveAlongPath(B_dot, movePoint(4*PI/6, PI/2, circleRadius, True), B_label), run_time = 2)
        # self.wait(1)
        
        # Yesterday we proved angle at the centre
        # self.add(circle, lines, A_group, B_group, C_group, O_group, ABO_angleLabel, OBC_angleLabel, ABO_x, OBC_y, AOC_angleLabel, AOC_2y, plus_text)
        # self.wait(1)
        
        # # Let's start by making AC equal to the diameter
        # # self.add(circle, lines, A_group, B_group, C_group, O_group)
        # unText = VGroup(ABO_x, OBC_y, AOC_2y, plus_text)        
        # self.play(Unwrite(unText), ABO_angleLabel.animate.scale(0, about_point = B), OBC_angleLabel.animate.scale(0, about_point = B), AOC_angleLabel.animate.scale(0, about_point = O))
        # self.remove(ABO_angleLabel, OBC_angleLabel, AOC_angleLabel)
        # self.wait(1)
        
        # self.play(MoveAlongPath(A_dot, movePoint(PI + offset, PI, circleRadius, True), A_label), MoveAlongPath(C_dot, movePoint(-offset, 0, circleRadius, False), C_label), FadeOut(AO_line_midpoint_line,CO_line_midpoint_line, run_time = 0.25), FadeIn(topHalf, bottomHalf), FadeOut(circle))
        
        # A = circle.point_at_angle(PI)
        # C = circle.point_at_angle(0)
        # A_dot = always_redraw( lambda : Dot(A, dotRadius))
        # C_dot = always_redraw( lambda : Dot(C, dotRadius))
        # AO_line = always_redraw(lambda: Line(A_dot.get_center(), O_dot.get_center(), color = GREY))
        # CO_line = always_redraw(lambda: Line(C_dot.get_center(), O_dot.get_center(), color = GREY))
        # AB_line = always_redraw(lambda: Line(A_dot.get_center(), B_dot.get_center(), color = GREY))
        # BC_line = always_redraw(lambda: Line(B_dot.get_center(), C_dot.get_center(), color = GREY))
        # triangle = VGroup(AO_line, AB_line, BC_line, CO_line)
        # semiCircle = VGroup(AO_line, CO_line, topHalf)
           
        # self.play(Indicate(triangle, color = YELLOW))
        # self.wait(1)
        
        # self.play(Indicate(semiCircle, color = YELLOW))
        # self.wait(1)
        
        # # Angle at the centre = 180
        # AOC_angleLabel = AnnularSector(0,1, PI, PI, 0.75, color = BLUE, arc_center = O_dot.get_center())
        # AOC_180 = MathTex("180^{\\circ}", color = BLUE).next_to(AOC_angleLabel, DOWN, buff=0.04) 
        # self.play(GrowFromPoint(AOC_angleLabel, O_dot.get_center()), Write(AOC_180))
        # self.wait(1)

        
        # # Angle at the circumference = 90
        # # ABC_angleLabel = AnnularSector(0, 1, PI/2, 5*PI/4, 0.75, color = RED, arc_center = B_dot.get_center())
        # W = B_dot.get_center()
        # Y = W.copy()
        # Y[1] -= 1
        # M = (W+Y)/2
        # v = W-M
        # v_perp = np.array([-v[1], v[0], 0])
        
        # X = M + v_perp
        # Z = M - v_perp
        
        # ABC_angleLabel = Polygon(W, X, Y, Z, fill_color = RED, fill_opacity = 0.75, stroke_width = 0)
        # ABC_90 = MathTex("90^{\\circ}", color = RED).next_to(ABC_angleLabel, DOWN, buff=0.04) 
        # self.play(GrowFromPoint(ABC_angleLabel, B_dot.get_center()), Write(ABC_90))
        # self.wait(1)
        
        # # Draw BO
        # self.play(Unwrite(ABC_90), Unwrite(AOC_180), ABC_angleLabel.animate.scale(0, about_point = B), AOC_angleLabel.animate.scale(0, about_point = O), Create(BO_line), Write(radius_Label))
        # self.wait(1)
        # self.play(Unwrite(radius_Label))
        # self.wait(1)
        
        # # Two ISO
        # leftTriange = always_redraw(
        #     lambda : Polygon(
        #         A_dot.get_center(), 
        #         B_dot.get_center(),
        #         O_dot.get_center(), 
        #         stroke_width = 0,
        #         fill_color = RED,
        #         fill_opacity = 0.75, 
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
        
        # # self.play(leftTriange.animate.scale(1, about_point = A), rightTriange.animate.scale(1, about_point = C))
        # self.play(GrowFromPoint(leftTriange, A), GrowFromPoint(rightTriange, C))
        # self.wait(1)
        # self.play(leftTriange.animate.scale(0, about_point=B_dot.get_center()), rightTriange.animate.scale(0, about_point=B_dot.get_center()))
        # self.remove(leftTriange, rightTriange)
        # self.wait(1)
        
        # # Label Base Angles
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
        
        
        # leftTriangleBaseLabels = VGroup(BAO_x, ABO_x)
        # rightTriangeBaseLabels = VGroup(BCO_y, OBC_y)
        # self.play(GrowFromEdge(ABO_angleLabel, B_dot.get_center()), GrowFromPoint(BAO_angleLabel, A_dot.get_center()),Write(leftTriangleBaseLabels))
        # self.wait(1)
        
        # self.play(GrowFromPoint(OBC_angleLabel, B_dot.get_center()), GrowFromPoint(BCO_angleLabel, C), Write(rightTriangeBaseLabels))
        # self.wait(1)
        
        # # Angles in a triangle add up to 360
        # textPos = np.array([0, -1.5, 0])
        # angleAddUpTo180_1 = MathTex("x + x + y + y = 180^{\\circ}", substrings_to_isolate=["x", "y", "180^{\\circ}"]).move_to(textPos)
        # angleAddUpTo180_1.set_color(GREY)
        # angleAddUpTo180_1.set_color_by_tex("x", RED)
        # angleAddUpTo180_1.set_color_by_tex("y", GREEN)
        # angleAddUpTo180_1.set_color_by_tex("180^{\\circ}", BLUE)
        
        
        # angleAddUpTo180_2 = MathTex("2x + 2y = 180^{\\circ}", substrings_to_isolate=["x", "y", "180^{\\circ}"]).move_to(textPos)
        # angleAddUpTo180_2.set_color(GREY)
        # angleAddUpTo180_2.set_color_by_tex("x", RED)
        # angleAddUpTo180_2.set_color_by_tex("y", GREEN)
        # angleAddUpTo180_2.set_color_by_tex("180^{\\circ}", BLUE)
        
        # angleAddUpTo180_3 = MathTex("2(x + y) = 180^{\\circ}", substrings_to_isolate=["x", "y", "180^{\\circ}"]).move_to(textPos)
        # angleAddUpTo180_3.set_color(GREY)
        # angleAddUpTo180_3.set_color_by_tex("x", RED)
        # angleAddUpTo180_3.set_color_by_tex("y", GREEN)
        # angleAddUpTo180_3.set_color_by_tex("180^{\\circ}", BLUE)
        
        # angleAddUpTo180_4 = MathTex("x + y = 90^{\\circ}", substrings_to_isolate=["x", "y", "90^{\\circ}"]).move_to(textPos)
        # angleAddUpTo180_4.set_color(GREY)
        # angleAddUpTo180_4.set_color_by_tex("x", RED)
        # angleAddUpTo180_4.set_color_by_tex("y", GREEN)
        # angleAddUpTo180_4.set_color_by_tex("90^{\\circ}", RED)
        
        # self.play(TransformMatchingShapes(leftTriangleBaseLabels, angleAddUpTo180_1), TransformMatchingShapes(rightTriangeBaseLabels, angleAddUpTo180_1))
        # self.play(TransformMatchingShapes(angleAddUpTo180_1, angleAddUpTo180_2))
        # self.play(TransformMatchingShapes(angleAddUpTo180_2, angleAddUpTo180_3))
        # self.play(TransformMatchingShapes(angleAddUpTo180_3, angleAddUpTo180_4))     
        # self.wait(1)
        
             
        # ABC_angleLabel = Polygon(W, X, Y, Z, fill_color = RED, fill_opacity = 0.75, stroke_width = 0)
        # ABC_90 = MathTex("90^{\\circ}", color = RED).next_to(ABC_angleLabel, DOWN, buff=0.04) 
        # self.play(ABO_angleLabel.animate.scale(0, about_point = B), OBC_angleLabel.animate.scale(0, about_point = B), BAO_angleLabel.animate.scale(0, about_point = A), BCO_angleLabel.animate.scale(0, about_point = C),GrowFromPoint(ABC_angleLabel, B) ,TransformMatchingShapes(angleAddUpTo180_4, ABC_90))
        # self.remove(ABO_angleLabel, OBC_angleLabel, BAO_angleLabel, BCO_angleLabel)
        # self.wait(1)
        
        # # Reset to beginning
        
        # # self.play(MoveAlongPath(A_dot, movePoint(PI, PI + offset, circleRadius, False), A_label), MoveAlongPath(C_dot, movePoint(0, -offset, circleRadius, True), C_label), FadeIn(circle))
        # A = circle.point_at_angle(PI + offset)
        # C = circle.point_at_angle(-offset)
        # A_dot = always_redraw( lambda : Dot(A, dotRadius))
        # C_dot = always_redraw( lambda : Dot(C, dotRadius))
        # AO_line = always_redraw(lambda: Line(A_dot.get_center(), O_dot.get_center(), color = GREY))
        # CO_line = always_redraw(lambda: Line(C_dot.get_center(), O_dot.get_center(), color = GREY))
        # AB_line = always_redraw(lambda: Line(A_dot.get_center(), B_dot.get_center(), color = GREY))
        # BC_line = always_redraw(lambda: Line(B_dot.get_center(), C_dot.get_center(), color = GREY))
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
        # xPlusY = VGroup(ABO_x, OBC_y, plus_text)
        # midpoints = VGroup(AO_line_midpoint_line, CO_line_midpoint_line)
        # self.play(ABC_angleLabel.animate.scale(0, about_point = B), GrowFromPoint(ABO_angleLabel, B), GrowFromPoint(OBC_angleLabel, B), Transform(ABC_90, xPlusY), GrowFromPoint(AOC_angleLabel, O_dot), Write(AOC_2y), MoveAlongPath(A_dot, movePoint(PI, PI + offset, circleRadius, False), A_label), MoveAlongPath(C_dot, movePoint(0, -offset, circleRadius, True), C_label), FadeIn(circle), DrawBorderThenFill(midpoints), Uncreate(BO_line))
        
        # Draw line BO only
         # Yesterday we proved angle at the centre
        # self.add(circle, lines, A_group, B_group, C_group, O_group, ABO_angleLabel, OBC_angleLabel, ABO_x, OBC_y, AOC_angleLabel, AOC_2y, plus_text)
        # self.wait(1)
        
        # # Let's start by making AC equal to the diameter
        # # self.add(circle, lines, A_group, B_group, C_group, O_group)
        # unText = VGroup(ABO_x, OBC_y, AOC_2y, plus_text)        
        # self.play(Unwrite(unText), ABO_angleLabel.animate.scale(0, about_point = B), OBC_angleLabel.animate.scale(0, about_point = B), AOC_angleLabel.animate.scale(0, about_point = O))
        # self.remove(ABO_angleLabel, OBC_angleLabel, AOC_angleLabel)
        # self.wait(1)
        
        # self.play(MoveAlongPath(A_dot, movePoint(PI + offset, PI, circleRadius, True), A_label), MoveAlongPath(C_dot, movePoint(-offset, 0, circleRadius, False), C_label), FadeOut(AO_line_midpoint_line,CO_line_midpoint_line, run_time = 0.25), FadeIn(topHalf, bottomHalf), FadeOut(circle))
        
        A = circle.point_at_angle(PI)
        C = circle.point_at_angle(0)
        A_dot = always_redraw( lambda : Dot(A, dotRadius))
        C_dot = always_redraw( lambda : Dot(C, dotRadius))
        AO_line = always_redraw(lambda: Line(A_dot.get_center(), O_dot.get_center(), color = GREY))
        CO_line = always_redraw(lambda: Line(C_dot.get_center(), O_dot.get_center(), color = GREY))
        AB_line = always_redraw(lambda: Line(A_dot.get_center(), B_dot.get_center(), color = GREY))
        BC_line = always_redraw(lambda: Line(B_dot.get_center(), C_dot.get_center(), color = GREY))
        triangle = VGroup(AO_line, AB_line, BC_line, CO_line)
        semiCircle = VGroup(AO_line, CO_line, topHalf)

        # # Angle at the centre = 180
        AOC_angleLabel = AnnularSector(0,1, PI, PI, 0.75, color = BLUE, arc_center = O_dot.get_center())
        AOC_180 = MathTex("180^{\\circ}", color = BLUE).next_to(AOC_angleLabel, DOWN, buff=0.04) 

        
        # Angle at the circumference = 90
        # ABC_angleLabel = AnnularSector(0, 1, PI/2, 5*PI/4, 0.75, color = RED, arc_center = B_dot.get_center())
        W = B_dot.get_center()
        Y = W.copy()
        Y[1] -= 1
        M = (W+Y)/2
        v = W-M
        v_perp = np.array([-v[1], v[0], 0])
        
        X = M + v_perp
        Z = M - v_perp
        
        ABC_angleLabel = Polygon(W, X, Y, Z, fill_color = RED, fill_opacity = 0.75, stroke_width = 0)

        ABC_90 = MathTex("90^{\\circ}", color = RED).next_to(ABC_angleLabel, DOWN, buff=0.04) 
        self.add(triangle, bottomHalf, AOC_angleLabel, ABC_angleLabel, B_label, A_label, O_label, C_label, topHalf)
        self.play(Unwrite(ABC_90), Unwrite(AOC_180), ABC_angleLabel.animate.scale(0, about_point = B), AOC_angleLabel.animate.scale(0, about_point = O))
        self.wait(1)
        self.play(Create(BO_line), Write(radius_Label))
        self.wait(1)
        self.play(Unwrite(radius_Label))
        self.wait(1)
        
        
        self.wait(1)