from manim import *

class CreatePowers(Scene):
    def construct(self):
        
        # VARIABLES
        fontSize = 72
        isolateOpacity = 0.15
        
        GREY = "#4B4E53"
        
        
        # Multi together
        t1 = MathTex(r"a^0 = 1 ", color = GREY, substrings_to_isolate=[r"a", r"1"])
        t1.set_color_by_tex(r"a", RED)
        t1.set_color_by_tex(r"1", RED)
                
        t2 = MathTex(r"a^m \div a^n = a^{m-n}", color = GREY, substrings_to_isolate=[r"a"])
        t2.set_color_by_tex(r"a", RED)
                
        self.add(t1)
        self.wait(1)
        self.play(TransformMatchingTex(t1, t2), rate_func = smooth)
        self.wait(1)

        
        # Simplifying a^0
        t3 = MathTex(r"a^m \div a^m", color = GREY, substrings_to_isolate=[r"a"])
        t3.set_color_by_tex(r"a", RED)
        
        self.play(TransformMatchingShapes(t2, t3), rate_func = smooth)
        self.wait(1)
        
        # numerator only
        t4 = MathTex(r"a^{m-m} = a^m \div a^m ", color = GREY, substrings_to_isolate=[r"a"])
        t4.set_color_by_tex(r"a", RED)
        
        t5 = MathTex(r"a^0 = a^{m-m} = a^m \div a^m", color = GREY, substrings_to_isolate=[r"a"])
        t5.set_color_by_tex(r"a", RED)
        
        self.play(TransformMatchingShapes(t3, t4), rate_func = smooth)
        self.wait(1)
        self.play(TransformMatchingShapes(t4, t5), rate_func = smooth)
        self.wait(1)
       
        t6 = MathTex(r"a^0 = a^{m-m} = 1", color = GREY, substrings_to_isolate=[r"a", r"1"])
        t6.set_color_by_tex(r"a", RED)
        t6.set_color_by_tex(r"1", RED)
        
        t7 = MathTex(r"a^0 =  1", color = GREY, substrings_to_isolate=[r"a", r"1"])
        t7.set_color_by_tex(r"a", RED)
        t7.set_color_by_tex(r"1", RED)
        
        self.play(TransformMatchingTex(t5, t6), rate_func = smooth)
        self.wait(1)
        self.play(TransformMatchingShapes(t6, t7), rate_func = smooth)
        self.wait(1)
        