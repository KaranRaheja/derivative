from manim import *

class CreateCircle(Scene):
    def construct(self):
        
        # VARIABLES
        dotRadius = 0
        circleRadius = 3
        
        GREY = "#4B4E53"
        
        circle = Circle(radius = circleRadius, stroke_width = 8, stroke_color = GREY)
        
        offset = 0.4
        A = circle.point_at_angle(-offset + PI)
        B = circle.point_at_angle(-offset)
        C = circle.point_at_angle(-PI/2 - 0.25)
        O = circle.get_center()
        
                
        A_dot = always_redraw( lambda : Dot(A, dotRadius))
        B_dot = always_redraw( lambda : Dot(B, dotRadius))
        C_dot = always_redraw( lambda : Dot(C, dotRadius))
        O_dot = always_redraw( lambda : Dot(O, 0.05, color = GREY))
        
        AB_line = always_redraw(lambda: Line(A_dot.get_center(), B_dot.get_center(), color = GREY))
        BC_line = always_redraw(lambda: Line(B_dot.get_center(), C_dot.get_center(), color = GREY))
        AC_line = Line(A, C, color = GREY)
        
    
        A_label = always_redraw( lambda :Text("A", color = GREY).next_to(A_dot, LEFT))
        B_label = always_redraw( lambda : Text("B", color = GREY).next_to(B_dot, RIGHT))
        C_label = always_redraw( lambda :Text("C", color = GREY).next_to(C_dot, DOWN))
        O_label = Text("O", color = GREY).next_to(O_dot, UP)

        shapeLabels = VGroup(A_label, B_label, C_label)
        shapeLines = VGroup(AB_line, BC_line, AC_line)
        # Here we have a triangle
        self.add(circle, AB_line, BC_line, AC_line, shapeLabels, O_dot, O_label)
        self.play(Indicate(shapeLines))
        self.wait(1)
        self.play(Indicate(circle))
        self.wait(1)
        
        # BAC = 2x
        BAC_angleLabel = AnnularSector(
                inner_radius=0, outer_radius=0.75,
                angle = Line(A, C).get_angle() - Line(A, B).get_angle(),
                start_angle= Line(A, B).get_angle(),
                fill_opacity = 0.75,
                fill_color = RED,
                arc_center = A_dot.get_center(),
                stroke_width=0.1
            )

        BAC_2x = MathTex("2", "x", color = RED).move_to(BAC_angleLabel.point_from_proportion(0.5)).shift(-0.1 * (BAC_angleLabel.point_from_proportion(0.5) - BC_line.get_center()))
        
        self.play(GrowFromPoint(BAC_angleLabel, A), Write(BAC_2x))
        self.wait(1)
        
        # ABC = 3x
        ABC_angleLabel = AnnularSector(
                inner_radius=0, outer_radius=0.75,
                angle = 2*PI - (Line(B, A).get_angle() - Line(B, C).get_angle()), 
                start_angle= Line(B, A).get_angle(),
                fill_opacity = 0.75,
                fill_color = GREEN,
                arc_center = B_dot.get_center(),
                stroke_width=0.1
            )

        ABC_3x = MathTex("3", "x", color = GREEN).move_to(ABC_angleLabel.point_from_proportion(0.5)).shift(-0.1 * (ABC_angleLabel.point_from_proportion(0.5) - AC_line.get_center()))
        
        self.play(GrowFromPoint(ABC_angleLabel, B), Write(ABC_3x))
        self.wait(1)
        
        # x?
        self.play(Indicate(BAC_2x[1]), Indicate(ABC_3x[1]))
        self.wait(1)
        
        # AB passes through O
        self.play(Indicate(AB_line))
        self.wait(1)
        self.play(Indicate(O_label))
        self.wait(1)
        
        # ACB = 90
        ACB_angleLabel = RightAngle(Line(C, A), Line(C, B), color = GREY)
        self.play(Create(ACB_angleLabel))
        self.wait(1)
        
        # Angle in...
        self.play(Indicate(ACB_angleLabel))
        self.wait(1)
        
        # ... semicircle
        bottomHalf_arc = Arc(circleRadius, -offset + PI, PI, stroke_width = 8, stroke_color = GREY)
        semicircleShape = VGroup(bottomHalf_arc, AB_line)
        self.play(Indicate(semicircleShape))
        self.wait(1)
        
        # Tri angles = 180
        self.play(Indicate(shapeLines))
        self.wait(1)
        
        # Indicate angles
        self.play(Indicate(BAC_angleLabel), Indicate(BAC_2x))
        self.wait(1)
        self.play(Indicate(ABC_angleLabel), Indicate(ABC_3x))
        self.wait(1)
        self.play(Indicate(ACB_angleLabel))
        self.wait(1)
        
        # Reset
        angleText = VGroup(ABC_3x, BAC_2x)
        self.play(Uncreate(ACB_angleLabel), Unwrite(angleText),
                  BAC_angleLabel.animate.scale(0, about_point = A), ABC_angleLabel.animate.scale(0, about_point = B))
        
        self.wait(1)
        
        self.remove(circle, AB_line, BC_line, AC_line, shapeLabels, O_dot, O_label, bottomHalf_arc)
        
        # Equations
        triAngles_1 = MathTex("2x", "+", "3x", "+90=180", color = GREY)
        triAngles_1.set_color_by_tex("2x", color = RED)
        triAngles_1.set_color_by_tex("3x", color = GREEN)
        
        triAngles_2 = MathTex("5x = 90", color = GREY)
        
        triAngles_3 = MathTex("x = 18", color = GREY)
        
        self.play(Write(triAngles_1))
        self.wait(1)
        
        self.play(TransformMatchingShapes(triAngles_1, triAngles_2))
        self.wait(1)
        
        self.play(TransformMatchingShapes(triAngles_2, triAngles_3))
        self.wait(1)
        