from manim import *

class CreateCircle(Scene):
    def construct(self):
        
        # VARIABLES
        dotRadius = 0
        circleRadius = 3
        fontSize = 72
        isolateOpacity = 0.15
        
        GREY = "#4B4E53"
        
        FCB_1 = MathTex("FCB + CFB + FBC = 180°", color = GREY, substrings_to_isolate=["FCB", "CFB"])
        FCB_1.set_color_by_tex("FCB", color = GREEN)
        FCB_1.set_color_by_tex("CFB", color = RED)

        FCB_2 = MathTex("FCB + x + 90° = 180°", color = GREY, substrings_to_isolate=["FCB", "x"])
        FCB_2.set_color_by_tex("FCB", color = GREEN)
        FCB_2.set_color_by_tex("x", color = RED)
        
        FCB_3 = MathTex("FCB = 90°-x", color = GREY, substrings_to_isolate=["FCB", "x"])
        FCB_3.set_color_by_tex("FCB", color = GREEN)
        FCB_3.set_color_by_tex("x", color = RED)
        
        self.play(Write(FCB_1))
        self.play(TransformMatchingShapes(FCB_1, FCB_2))
        self.play(TransformMatchingShapes(FCB_2, FCB_3))
        self.play(Unwrite(FCB_3))
        self.wait(1)
        
        FCE_1 = MathTex("FCB + BCE = FCE", color = GREY, substrings_to_isolate=["FCB", "BCE"])
        FCE_1.set_color_by_tex("FCB", color = GREEN)
        FCE_1.set_color_by_tex("BCE", color = RED)
        
        FCE_2 = MathTex("FCB + BCE = 90", color = GREY, substrings_to_isolate=["FCB", "BCE"])
        FCE_2.set_color_by_tex("FCB", color = GREEN)
        FCE_2.set_color_by_tex("BCE", color = RED)
        
        FCE_3 = MathTex("(90-x) + BCE = 90", color = GREY, substrings_to_isolate=["90-x", "BCE"])
        FCE_3.set_color_by_tex("90-x", color = GREEN)
        FCE_3.set_color_by_tex("BCE", color = RED)
        
        FCE_4 = MathTex("BCE = x", color = GREY, substrings_to_isolate=["BCE", "x"])
        FCE_4.set_color_by_tex("x", color = RED)
        FCE_4.set_color_by_tex("BCE", color = RED)
        
        self.play(Write(FCE_1))
        self.play(TransformMatchingShapes(FCE_1, FCE_2))
        self.play(TransformMatchingShapes(FCE_2, FCE_3))
        self.play(TransformMatchingShapes(FCE_3, FCE_4))
        self.play(Unwrite(FCE_4))
        self.wait(1)
        
        OGC_1 = MathTex("COG + OCG + OGC = 180", color = GREY, substrings_to_isolate=["OCG", "COG"])
        OGC_1.set_color_by_tex("OCG", color = GREEN)
        OGC_1.set_color_by_tex("COG", color = RED)
        
        OGC_2 = MathTex("x + y + 90 = 180", color = GREY, substrings_to_isolate=["x", "y"])
        OGC_2.set_color_by_tex("y", color = GREEN)
        OGC_2.set_color_by_tex("x", color = RED)
        
        OGC_3 = MathTex("x + y = 90", color = GREY, substrings_to_isolate=["x", "y"])
        OGC_3.set_color_by_tex("y", color = GREEN)
        OGC_3.set_color_by_tex("x", color = RED)
        
        self.play(Write(OGC_1))
        self.play(TransformMatchingShapes(OGC_1, OGC_2))
        self.play(TransformMatchingShapes(OGC_2, OGC_3))
        self.play(Unwrite(OGC_3))
        self.wait(1)
        
        BCE_1 = MathTex("BCE + OCG = 90", color = GREY, substrings_to_isolate=["OCG", "BCE"])
        BCE_1.set_color_by_tex("OCG", color = GREEN)
        BCE_1.set_color_by_tex("BCE", color = RED)
        
        BCE_2 = MathTex("BCE + y = 90", color = GREY, substrings_to_isolate=["y", "BCE"])
        BCE_2.set_color_by_tex("y", color = GREEN)
        BCE_2.set_color_by_tex("BCE", color = RED)
        
        BCE_3 = MathTex("BCE = x", color = GREY, substrings_to_isolate=["x", "BCE"])
        BCE_3.set_color_by_tex("x", color = RED)
        BCE_3.set_color_by_tex("BCE", color = RED)
        
        self.play(Write(BCE_1))
        self.play(TransformMatchingShapes(BCE_1, BCE_2))
        self.play(TransformMatchingShapes(BCE_2, BCE_3))
        self.play(Unwrite(BCE_3))
        self.wait(1)