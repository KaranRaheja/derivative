from manim import *

class CreatePowers(Scene):
    def construct(self):
        
        # VARIABLES
        fontSize = 72
        isolateOpacity = 0.15
        
        GREY = "#4B4E53"
        
        
        # Multi together
        t1 = MathTex(r"2^2 \times 2^3 = 2^5", color = GREY, substrings_to_isolate=["2"])
        for i in [0, 4, 6]:
            t1[i].set_color(RED)
        
        t2 = MathTex(r"2^{2+3} = 2^5", color = GREY, substrings_to_isolate=["2"])
        for i in [0, 4]:
            t2[i].set_color(RED)  
        
        self.play(Write(t1), rate_func = smooth)
        self.wait(1)
        self.play(TransformMatchingTex(t1, t2), rate_func = smooth)
        self.wait(1)
        
        # 2^2 means 2x2        
        t3 = MathTex(r"2^2 \times 2^3", color = GREY, substrings_to_isolate=["2"])
        for i in [0, 4]:
            t3[i].set_color(RED)
        
        t4 = MathTex(r"2\times2 \times 2^3", color = GREY, substrings_to_isolate=["2"])
        for i in [0, 2, 4]:
            t4[i].set_color(RED)
        
        t5 = MathTex(r"2\times 2 \times 2\times 2 \times 2", color = GREY, substrings_to_isolate=["2", r"\times"])
        t5.set_color_by_tex("2", RED)
        
        self.play(TransformMatchingTex(t2, t3), rate_func = smooth)
        self.wait(1)
        self.play(TransformMatchingTex(t3, t4), rate_func = smooth)
        self.wait(1)
        self.play(TransformMatchingTex(t4, t5), rate_func = smooth)
        self.wait(1)
        # self.play(Indicate(t5.get_part_by_tex(r"\times")))
        # self.wait(1) 
        
        t6 = MathTex(r"2\times 2 \times 2\times 2 \times 2 = 2^5", color = GREY, substrings_to_isolate=["2"])
        t6.set_color_by_tex("2", RED)   
        
        t7 = MathTex(r"2^{2+3} = 2^5", color = GREY, substrings_to_isolate=["2"])
        for i in [0, 4]:
            t7[i].set_color(RED)     
        
        self.play(TransformMatchingTex(t5, t6), rate_func = smooth)
        self.wait(1)
        self.play(TransformMatchingTex(t6, t7), rate_func = smooth)
        self.wait(1)
        
        t8 = MathTex(r"a^2 \times a^3 = a^{2+3}", color = GREY, substrings_to_isolate=["a"])
        t8.set_color_by_tex("a", RED)
        
        t9 = MathTex(r"a^m \times a^n = a^{m+n}", color = GREY, substrings_to_isolate=["a", r"\times"])
        t9.set_color_by_tex("a", RED)
        
        self.play(TransformMatchingShapes(t7, t8), rate_func = smooth)
        self.wait(1)
        self.play(TransformMatchingTex(t8, t9), rate_func = smooth)
        self.wait(1)
        
        # Long example
        t10 = MathTex(r"2^{14}\times3^4\times2^{5}\times3^6 + 2^{7}\times3^{9}\times 3^5", color = GREY, substrings_to_isolate=["2", "3"])
        t10.set_color_by_tex("2", RED)
        t10.set_color_by_tex("3", GREEN)
        
        t11 = MathTex(r"2^{14}\times2^{5}\times3^4\times3^6 + 2^{7}\times3^{9}\times 3^5", color = GREY, substrings_to_isolate=["2", "3"])
        t11.set_color_by_tex("2", RED)
        t11.set_color_by_tex("3", GREEN)
        
        t12 = MathTex(r"2^{14+5}\times3^{4+6}+2^7\times3^{9+5}", color = GREY, substrings_to_isolate=["2", "3", "2^{19}", "3^{10}", "2^7", "3^{14}", "+"])
        t12.set_color_by_tex("2", RED)
        t12.set_color_by_tex("3", GREEN)
        
        
        self.play(TransformMatchingShapes(t9, t10), rate_func = smooth)
        self.wait(1)
        self.play(TransformMatchingTex(t10, t11), rate_func = smooth)
        self.wait(1)
        self.play(TransformMatchingTex(t11, t12), rate_func = smooth)
        self.wait(1)
        
        # Notice 3^10
        t13 = MathTex(r"2^{19} \times 3^{10} + 2^7 \times 3^{14}", color = GREY, substrings_to_isolate=["2", "3", r"2^{19}", r"3^{10}", r"2^7", r"3^{14}", "+"])
        t13.set_color_by_tex("2", RED)
        t13.set_color_by_tex("3", GREEN)
        
        
        self.play(TransformMatchingTex(t12, t13), rate_func = smooth)
        self.wait(1)
        # self.play(Indicate(t13.get_part_by_tex(r"2^{19}")))
        # self.wait(1)
        # self.play(Indicate(t13.get_part_by_tex(r"2^{7}")))
        # self.wait(1)
        # self.play(Indicate(t13.get_part_by_tex(r"3^{10}")))
        # self.wait(1)
        # self.play(Indicate(t13.get_part_by_tex(r"3^{14}")))
        # self.wait(1)
        self.play(Indicate(t13.get_part_by_tex("+")))
        self.wait(1)
        
        # Further Simplify
        t14 = MathTex(r"(2^{7}\times3^{10})(2^{12}+3^4) ", color = GREY, substrings_to_isolate=["2", "3", "2^{19}", "3^{10}", "2^7", "3^{11}", "+"])
        for i in [1, 5]:
            t14[i].set_color(RED) 
        t14.set_color_by_tex("3", GREEN)
        
        self.play(TransformMatchingShapes(t13, t14), rate_func = smooth)
        self.wait(1)
        
        # Algebratically
        t15 = MathTex(r"a^{14}b^4\timesa^{5}b^6 + a^{7}b^{9}\times b^5", color = GREY, substrings_to_isolate=["a", "b"])
        t15.set_color_by_tex("a", RED)
        t15.set_color_by_tex("b", GREEN)
        
        t16 = MathTex(r"a^{14+5}b^{4+6}+a^7b^{9+5}=a^{19}b^{10}+a^7b^{14}", color = GREY, substrings_to_isolate=["a", "b"])
        t16.set_color_by_tex("a", RED)
        t16.set_color_by_tex("b", GREEN)
        
        t17 = MathTex(r"a^{19}b^{10}+a^7b^{14} = a^{7}b^{10}(a^{12}+b^4) ", color = GREY, substrings_to_isolate=["a", "b"])
        t17.set_color_by_tex("a", RED)
        t17.set_color_by_tex("b", GREEN)
        
        self.play(TransformMatchingShapes(t14, t15), rate_func = smooth)
        self.wait(1)
        self.play(TransformMatchingTex(t15, t16), rate_func = smooth)
        self.wait(1)
        self.play(TransformMatchingTex(t16, t17), rate_func = smooth)
        self.wait(1)
        self.play(Unwrite(t17), rate_func = smooth)
        self.wait(1)